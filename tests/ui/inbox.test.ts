// P06 Inbox data layer: real Postgres (PGlite + schema.sql + seed.sql); processMessage replaced by a fake that
// stores the message the way the real one does (saveIncoming) and labels it, so no ILMU call is made.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiInvalid, AiPaused, callJson } from "@/lib/ilmu";
import { creditOut, customerNames, importCsv, importExport, importShot, ingest, loadInbox, loadInboxView, needsHer, relabel, stampToIso, toNormalized, type CustomerRow } from "@/app/(app)/inbox/inbox";
import { finishMessage, saveIncoming, type Db } from "@/lib/orders";
import type { Label, NormalizedMessage, ProcessResult } from "@/lib/schemas";
import { SAMPLE_FORM_CSV } from "@/lib/demo";
import { MAX_CSV_ROWS } from "@/lib/formCsv";

vi.mock("@/lib/ilmu", async (orig) => ({ ...(await orig<typeof import("@/lib/ilmu")>()), callJson: vi.fn() }));

const KUIH = "a0000000-0000-4000-8000-000000000001";
const AYU = "a0000000-0000-4000-8000-000000000051";
const NOW = new Date("2026-12-02T10:00:00+08:00");

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;

let pg: PGlite;
let db: Db;

beforeEach(async () => {
  pg = new PGlite();
  await pg.exec(SUPABASE_STUB);
  await pg.exec(readFileSync("supabase/schema.sql", "utf8"));
  await pg.exec(readFileSync("supabase/seed.sql", "utf8"));
  db = { query: (sql, params) => pg.query(sql, params), transaction: (fn) => pg.transaction((tx) => fn(tx)) } as Db;
}, 60_000);
afterEach(async () => {
  await pg?.close();
});

/** Stands in for processMessage: saves like the real one, then labels by keyword. */
const fakeProcess = (calls: string[] = []) =>
  async (shopId: string, m: NormalizedMessage, q: Db = db): Promise<ProcessResult> => {
    calls.push(`${m.sender}:${m.text}`);
    const { messageId } = await saveIncoming(q, shopId, m);
    const label: Label = /tukar/.test(m.text ?? "") ? "change" : /transfer/.test(m.text ?? "") ? "payment" : "order";
    await q.query(`update messages set status = 'processed', label = $2, label_by = 'ai' where id = $1`, [messageId, label]);
    return { message_id: messageId, status: "processed", ai: null, order_id: null, review_reason: null, candidate_order_ids: [] };
  };

// Year 2027 so the pasted lines are newer than every seed message (seed times are now() - n hours).
const PASTE = [
  "[2/12/27, 9:01 am] Aina: kak nak 2 kotak seri muka sabtu",
  "[2/12/27, 9:02 am] Aina: eh tukar jadi 3 ye",
  "[2/12/27, 9:03 am] Ben: nak kuih lapis 1 kotak",
  "[2/12/27, 9:04 am] Chloe: dah transfer rm24",
  "[2/12/27, 9:05 am] Dina: ada kuih lapis lagi tak?",
].join("\n");
const PASTED_FROM = "2027-01-01T00:00:00.000Z";

describe("stampToIso", () => {
  it("reads WhatsApp stamps as day/month in Malaysia time", () => {
    expect(stampToIso("1/12, 9:01 pm", NOW)).toBe("2026-12-01T13:01:00.000Z");
    expect(stampToIso("1/12/26, 9:01:05 AM", NOW)).toBe("2026-12-01T01:01:05.000Z");
    expect(stampToIso("01/12/2026, 21:01", NOW)).toBe("2026-12-01T13:01:00.000Z");
    expect(stampToIso("2/12, 12:30 am", NOW)).toBe("2026-12-01T16:30:00.000Z");
  });
  it("puts a yearless stamp in last year when this year would be in the future", () => {
    expect(stampToIso("31/12, 11:00 pm", NOW)).toBe("2025-12-31T15:00:00.000Z");
  });
  it("falls back to now for a missing or broken stamp", () => {
    expect(stampToIso(undefined, NOW)).toBe(NOW.toISOString());
    expect(stampToIso("32/13, 9:00 am", NOW)).toBe(NOW.toISOString());
  });
});

describe("toNormalized", () => {
  it("keeps the sender WhatsApp wrote and tags every message as paste", () => {
    const r = toNormalized(PASTE, undefined, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.messages).toHaveLength(5);
    expect(r.messages[0]).toEqual({ sender: "Aina", text: "kak nak 2 kotak seri muka sabtu", sent_at: "2027-12-02T01:01:00.000Z", channel: "paste" });
    expect(r.messages.map((m) => m.sender)).toEqual(["Aina", "Aina", "Ben", "Chloe", "Dina"]);
  });
  it("asks From who? when a line has no sender, and uses the answer", () => {
    expect(toNormalized("nak 2 kotak\nsabtu ambik", undefined, NOW)).toEqual({ ok: false, error: "needs_sender" });
    expect(toNormalized("nak 2 kotak\nsabtu ambik", "   ", NOW)).toEqual({ ok: false, error: "needs_sender" });
    const r = toNormalized("nak 2 kotak\nsabtu ambik", " Aina ", NOW);
    if (!r.ok) throw new Error("expected ok");
    expect(r.messages.map((m) => [m.sender, m.text])).toEqual([["Aina", "nak 2 kotak"], ["Aina", "sabtu ambik"]]);
    // no stamps: keep paste order with increasing times
    expect(r.messages[0].sent_at < r.messages[1].sent_at).toBe(true);
  });
  it("rejects an empty paste", () => {
    expect(toNormalized("  \n \n", "Aina", NOW)).toEqual({ ok: false, error: "empty" });
  });
});

describe("ingest + loadInbox", () => {
  it("pasting 5 lines shows 5 labelled messages, grouped per customer, newest first", async () => {
    const r = toNormalized(PASTE, undefined, NOW);
    if (!r.ok) throw new Error("expected ok");
    expect(await ingest(db, KUIH, r.messages, fakeProcess())).toEqual({ ok: 5, failed: 0, paused: 0, noCredit: 0 });

    const inbox = await loadInbox(db, KUIH);
    const pasted = inbox.flatMap((c) => c.messages).filter((m) => m.sentAt >= PASTED_FROM);
    expect(pasted).toHaveLength(5);
    expect(pasted.every((m) => m.label !== null && m.channel === "paste")).toBe(true);
    // customers ordered by their newest message; messages inside newest first
    expect(inbox.map((c) => c.name)).toEqual(["Dina", "Chloe", "Ben", "Aina"]);
    const aina = inbox.find((c) => c.name === "Aina")!;
    expect(aina.messages.slice(0, 2).map((m) => [m.text, m.label])).toEqual([
      ["eh tukar jadi 3 ye", "change"], ["kak nak 2 kotak seri muka sabtu", "order"]]);
    const times = aina.messages.map((m) => m.sentAt);
    expect([...times].sort().reverse()).toEqual(times);
  });

  it("keeps one customer's messages in order but does not wait between customers", async () => {
    const r = toNormalized(PASTE, undefined, NOW);
    if (!r.ok) throw new Error("expected ok");
    const calls: string[] = [];
    await ingest(db, KUIH, r.messages, fakeProcess(calls));
    expect(calls.indexOf("Aina:kak nak 2 kotak seri muka sabtu")).toBeLessThan(calls.indexOf("Aina:eh tukar jadi 3 ye"));
  });

  it("counts a message whose processing failed, and keeps going", async () => {
    const r = toNormalized(PASTE, undefined, NOW);
    if (!r.ok) throw new Error("expected ok");
    const ok = fakeProcess();
    const flaky = async (shopId: string, m: NormalizedMessage, q?: Db) => {
      if (m.sender === "Ben") throw new Error("ILMU_API_KEY is not set");
      return ok(shopId, m, q);
    };
    expect(await ingest(db, KUIH, r.messages, flaky)).toEqual({ ok: 4, failed: 1, paused: 0, noCredit: 0 });
  });

  it("pasting a paused message again re-runs the stored one, no second row (#158)", async () => {
    const r = toNormalized("nak 2 kotak kuih", "Siti", NOW);
    if (!r.ok) throw new Error("expected ok");
    const pause = async (shopId: string, m: NormalizedMessage, q: Db) => {
      const { messageId } = await saveIncoming(q, shopId, m);
      await finishMessage(q, messageId, "ai_paused", null, { reason: "no_credit", candidate_order_ids: [] });
      return { status: "ai_paused", review_reason: "no_credit" };
    };
    await ingest(db, KUIH, r.messages, pause);
    vi.mocked(callJson).mockRejectedValueOnce(new AiPaused("no_credit")); // still out of credit
    const again = toNormalized("nak 2 kotak kuih", "Siti", new Date(NOW.getTime() + 60_000));
    if (!again.ok) throw new Error("expected ok");
    expect(await ingest(db, KUIH, again.messages, pause)).toEqual({ ok: 0, failed: 0, paused: 1, noCredit: 1 });
    expect(vi.mocked(callJson)).toHaveBeenCalledTimes(1);
    expect((await pg.query(`select 1 from messages where text = 'nak 2 kotak kuih'`)).rows).toHaveLength(1);
  });

  it("shows only incoming messages of this shop, image-only ones included", async () => {
    const inbox = await loadInbox(db, KUIH);
    const all = inbox.flatMap((c) => c.messages);
    const shops = await pg.query<{ shop_id: string }>(
      `select distinct shop_id from messages where id = any($1::uuid[])`, [all.map((m) => m.id)]);
    expect(shops.rows.every((s) => s.shop_id === KUIH)).toBe(true);
    const outs = await pg.query(`select 1 from messages where id = any($1::uuid[]) and direction = 'out'`, [all.map((m) => m.id)]);
    expect(outs.rows).toHaveLength(0);
    expect(all.some((m) => m.text === null && m.image !== null)).toBe(true);
  });
});

describe("relabel", () => {
  it("changes the label, marks it the seller's, logs it, and survives a reload", async () => {
    const r = toNormalized(PASTE, undefined, NOW);
    if (!r.ok) throw new Error("expected ok");
    await ingest(db, KUIH, r.messages, fakeProcess());
    const msg = (await loadInbox(db, KUIH)).find((c) => c.name === "Dina")!.messages[0];
    expect(msg.label).toBe("order");

    expect(await relabel(db, KUIH, msg.id, "question")).toBe(true);

    const again = (await loadInbox(db, KUIH)).find((c) => c.name === "Dina")!.messages[0];
    expect(again).toMatchObject({ id: msg.id, label: "question", labelBy: "seller" });
    const log = await pg.query<{ actor: string; kind: string; before: unknown; after: unknown }>(
      `select actor, kind, before, after from activity_log where entity = 'messages' and entity_id = $1`, [msg.id]);
    expect(log.rows).toEqual([{ actor: "seller", kind: "label_changed", before: { label: "order" }, after: { label: "question" } }]);
  });

  it("labels a message the AI never read (no label yet)", async () => {
    const r = toNormalized("nak 2 kotak", "Aina", NOW);
    if (!r.ok) throw new Error("expected ok");
    await ingest(db, KUIH, r.messages, async (shopId, m, q) => saveIncoming(q, shopId, m)); // stays `new`, no label
    const msg = (await loadInbox(db, KUIH)).flatMap((c) => c.messages).find((m) => m.text === "nak 2 kotak")!;
    expect(msg).toMatchObject({ label: null, status: "new" });
    expect(await relabel(db, KUIH, msg.id, "order")).toBe(true);
    const log = await pg.query<{ before: unknown; after: unknown }>(
      `select before, after from activity_log where entity_id = $1`, [msg.id]);
    expect(log.rows).toEqual([{ before: { label: null }, after: { label: "order" } }]);
  });

  it("refuses another shop's message and a label outside the list", async () => {
    const r = toNormalized(PASTE, undefined, NOW);
    if (!r.ok) throw new Error("expected ok");
    await ingest(db, KUIH, r.messages, fakeProcess());
    const msg = (await loadInbox(db, KUIH)).find((c) => c.name === "Dina")!.messages[0];
    expect(await relabel(db, AYU, msg.id, "question")).toBe(false);
    await expect(relabel(db, KUIH, msg.id, "spam" as Label)).rejects.toThrow();
    expect((await loadInbox(db, KUIH)).find((c) => c.name === "Dina")!.messages[0].label).toBe("order");
  });
});

describe("customerNames", () => {
  it("lists this shop's customers once each, A to Z, for From who? autocomplete", async () => {
    expect(await customerNames(db, KUIH)).toEqual(["Aina", "Ben", "Chloe", "Dina"]);
  });
});

describe("loadInboxView (summary strip + one row per customer)", () => {
  it("gives each customer their open orders: items x qty, pickup, total, pay status; cancelled ones left out", async () => {
    const { rows } = await loadInboxView(db, KUIH);
    const by = (n: string) => rows.find((r) => r.name === n)!;
    expect(by("Aina").orders.map((o) => [o.lines, o.total, o.payStatus])).toEqual([
      [[{ item: "Seri muka", qty: 2, unit: "kotak" }], 24, "unpaid"]]);
    expect(by("Dina").orders[0]).toMatchObject({ total: 28, payStatus: "paid", status: "open" });
    expect(by("Dina").orders[0].lines.map((l) => [l.item, l.qty])).toEqual([["Karipap", 1], ["Kuih lapis", 2]]);
    expect(by("Ben").orders[0]).toMatchObject({ total: 36, payStatus: "check", changed: true });
    expect(by("Ben").orders[0].pickupAt).toMatch(/T02:00:00\.000Z$/); // 10:00 Malaysia time
    expect(by("Chloe").orders).toEqual([]);
  });

  it("counts customers per chip, from saved data only (seed comments in supabase/seed.sql)", async () => {
    const { counts, rows } = await loadInboxView(db, KUIH);
    expect(counts).toEqual({ orders: 3, questions: 1, cancel: 1, complaint: 0 });
    const who = (f: keyof CustomerRow["flags"]) => rows.filter((r) => r.flags[f]).map((r) => r.name).sort();
    expect(who("orders")).toEqual(["Aina", "Ben", "Dina"]);
    expect(who("look")).toEqual(["Chloe"]);      // unknown item
    expect(who("questions")).toEqual(["Chloe"]); // the 5-hour-old question with no reply; the answered one doesn't count
    expect(who("cancel")).toEqual(["Aina"]);     // her karipap cancel has no reply yet
  });

  it("filters rows to one chip and keeps newest-first order", async () => {
    const all = await loadInboxView(db, KUIH);
    const only = await loadInboxView(db, KUIH, "orders");
    expect(only.rows.map((r) => r.name)).toEqual(all.rows.filter((r) => r.flags.orders).map((r) => r.name));
    expect(only.counts).toEqual(all.counts); // chip counts never change with the filter
  });

  it("each row carries the customer's latest message for the preview", async () => {
    const r = toNormalized(PASTE, undefined, NOW);
    if (!r.ok) throw new Error("expected ok");
    await ingest(db, KUIH, r.messages, fakeProcess());
    const { rows } = await loadInboxView(db, KUIH);
    expect(rows.find((r) => r.name === "Dina")).toMatchObject({ last: { text: "ada kuih lapis lagi tak?" } });
  });

  it("puts rows that wait for her first; the summary counts real customers only, never simulator ones", async () => {
    const before = await loadInboxView(db, KUIH);
    const flagged = before.rows.map(needsHer);
    expect(flagged).toEqual([...flagged].sort((x, y) => Number(y) - Number(x)));
    expect(before.waiting).toBe(before.rows.filter((r) => r.real && needsHer(r)).length);
    const at = new Date(Date.now() - 3 * 60_000).toISOString();
    await saveIncoming(db, KUIH, { sender: "Demo", text: "hi", sent_at: at, channel: "simulator" });
    const after = await loadInboxView(db, KUIH);
    expect(after.rows.find((r) => r.name === "Demo")).toMatchObject({ real: false });
    expect(after.people).toBe(before.people);
  });
});

describe("loadInbox for one customer (thread page)", () => {
  it("returns only that customer's messages", async () => {
    const all = await loadInbox(db, KUIH);
    const chloe = all.find((c) => c.name === "Chloe")!;
    expect(await loadInbox(db, KUIH, chloe.id)).toEqual([chloe]);
    expect(await loadInbox(db, AYU, chloe.id)).toEqual([]);
    expect(await loadInbox(db, KUIH, "not-a-uuid")).toEqual([]);
  });
});

describe("creditOut (#123 out-of-credit banner)", () => {
  /** Saves like processMessage and ends the way it does when ILMU pauses (402 → no_credit, 429 → rate_limit). */
  const paused = (reason: "no_credit" | "rate_limit") =>
    async (shopId: string, m: NormalizedMessage, q: Db = db): Promise<ProcessResult> => {
      const { messageId } = await saveIncoming(q, shopId, m);
      await finishMessage(q, messageId, "ai_paused", null, { reason, candidate_order_ids: [] });
      return { message_id: messageId, status: "ai_paused", ai: null, order_id: null, review_reason: reason, candidate_order_ids: [] };
    };
  const paste = async (shopId: string, text: string, process: Parameters<typeof ingest>[3]) => {
    const r = toNormalized(text, "Aina", NOW);
    if (!r.ok) throw new Error("expected ok");
    await ingest(db, shopId, r.messages, process);
  };

  it("is off for a shop whose AI is working", async () => {
    expect(await creditOut(db, KUIH)).toBe(false);
  });

  it("is on while the newest message the AI handled was paused for no credit", async () => {
    await paste(KUIH, "[2/12/27, 9:01 am] Aina: nak 2 kotak seri muka", fakeProcess());
    await paste(KUIH, "[2/12/27, 9:02 am] Aina: nak kuih lapis 1 kotak", paused("no_credit"));
    expect(await creditOut(db, KUIH)).toBe(true);
  });

  it("goes off once a newer message goes through after a top-up", async () => {
    await paste(KUIH, "[2/12/27, 9:01 am] Aina: nak kuih lapis 1 kotak", paused("no_credit"));
    await paste(KUIH, "[2/12/27, 9:02 am] Aina: nak 2 kotak seri muka", fakeProcess());
    expect(await creditOut(db, KUIH)).toBe(false);
  });

  it("a busy AI is not out of credit", async () => {
    await paste(KUIH, "nak kuih lapis 1 kotak", paused("rate_limit"));
    expect(await creditOut(db, KUIH)).toBe(false);
  });

  it("another shop's credit doesn't show here", async () => {
    await paste(AYU, "nak 1 bundle", paused("no_credit"));
    expect(await creditOut(db, KUIH)).toBe(false);
    expect(await creditOut(db, AYU)).toBe(true);
  });
});

describe("importCsv (Google Form)", () => {
  it("adds each row once as a form message; the same file again adds nothing", async () => {
    const calls: string[] = [];
    const csv = SAMPLE_FORM_CSV["Kuih Kak Ani"];
    expect(await importCsv(db, KUIH, csv, NOW, fakeProcess(calls))).toMatchObject({ ok: 4, skipped: 0, failed: 0 });
    expect(calls[0]).toBe("Farah:Seri muka 2 kotak, COD, ambil Esok petang");
    expect(await importCsv(db, KUIH, csv, NOW, fakeProcess(calls))).toMatchObject({ ok: 0, skipped: 4 });
    expect(calls).toHaveLength(4);
    const { rows } = await db.query(`select count(*)::int as n from messages where shop_id = $1 and channel = 'form'`, [KUIH]);
    expect(rows[0].n).toBe(4);
  });
  it("re-importing rows with no Timestamp adds nothing", async () => {
    const csv = "Name,Order\nAli,Karipap 3\nSiti,Kuih 2";
    expect(await importCsv(db, KUIH, csv, NOW, fakeProcess())).toMatchObject({ ok: 2, skipped: 0 });
    expect(await importCsv(db, KUIH, csv, new Date(NOW.getTime() + 60_000), fakeProcess())).toMatchObject({ ok: 0, skipped: 2 });
  });
  it("refuses more than MAX_CSV_ROWS new rows before any AI call", async () => {
    const calls: string[] = [];
    const csv = ["Name,Order", ...Array.from({ length: MAX_CSV_ROWS + 1 }, (_, i) => `C${i},Karipap ${i}`)].join("\n");
    expect(await importCsv(db, KUIH, csv, NOW, fakeProcess(calls))).toBe("too_many_rows");
    expect(calls).toHaveLength(0);
  });
  it("returns null for a file with no order rows", async () => {
    expect(await importCsv(db, KUIH, "Timestamp,Name\n", NOW, fakeProcess())).toBeNull();
  });
});

describe("importExport (WhatsApp chat export)", () => {
  const AFTER = new Date("2026-12-10T09:00:00+08:00"); // the fixture chat runs 28/11 to 13/12/26: all inside 14 days
  const file = (name: string) => readFileSync(`tests/fixtures/export/${name}`);

  it("asks which name is the seller, then imports only the customer's lines, once", async () => {
    const calls: string[] = [];
    expect(await importExport(db, KUIH, file("android.txt"), undefined, AFTER, fakeProcess(calls))).toEqual({ pick: ["Aina", "Kak Ros Kuih"] });
    expect(calls).toHaveLength(0);
    const r = await importExport(db, KUIH, file("android.txt"), "Kak Ros Kuih", AFTER, fakeProcess(calls));
    expect(r).toMatchObject({ ok: 4, skipped: 0, failed: 0 });
    expect(calls.every((c) => c.startsWith("Aina:"))).toBe(true);
    expect(await importExport(db, KUIH, file("android.txt"), "Kak Ros Kuih", AFTER, fakeProcess(calls))).toMatchObject({ ok: 0, skipped: 4 });
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from messages where shop_id = $1 and channel = 'export'`, [KUIH]);
    expect(rows[0].n).toBe(4);
  });

  it("reads the .zip an iPhone makes", async () => {
    const calls: string[] = [];
    expect(await importExport(db, KUIH, file("iphone.zip"), "Kak Ros Kuih", AFTER, fakeProcess(calls))).toMatchObject({ ok: 5 });
    expect(calls[0]).toBe("Aina:Assalamualaikum kak");
  });

  it("leaves out lines older than 14 days, and says when a file can't be read", async () => {
    expect(await importExport(db, KUIH, file("android.txt"), "Kak Ros Kuih", new Date("2027-02-01"), fakeProcess())).toBeNull();
    expect(await importExport(db, KUIH, Buffer.from("PKbroken"), undefined, AFTER, fakeProcess())).toBe("bad_file");
  });
});

describe("importShot (chat screenshot, ILMU mocked)", () => {
  const IMAGE = "data:image/png;base64,iVBORw0KGgo=";
  const fx = (name: string) => JSON.parse(readFileSync(`tests/fixtures/${name}`, "utf8"));

  it("reads the screenshot with vision and runs each customer bubble through processMessage", async () => {
    const shot = fx("screenshots/order-thread.json");
    const chat = { ...fx("ilmu/question.json").ai, label: "other", draft: "" };
    vi.mocked(callJson).mockReset().mockResolvedValueOnce(shot.read).mockResolvedValueOnce(chat)
      .mockResolvedValueOnce(fx("ilmu/new-order.json").ai).mockResolvedValueOnce(chat);
    expect(await importShot(db, KUIH, IMAGE, NOW)).toEqual({ ok: 3, failed: 0, paused: 0, noCredit: 0, skipped: 0 });
    expect(vi.mocked(callJson).mock.calls[0][2]).toEqual([IMAGE]);
    const { rows } = await db.query<{ sent_at: Date }>(`select sent_at from messages where channel = 'screenshot' and sent_at::date = '2026-12-02' order by sent_at`);
    expect(rows.map((r) => new Date(r.sent_at).toISOString())[0]).toBe("2026-12-02T12:14:00.000Z"); // today in Malaysia, 8:14 pm
  });

  it("output that fails the zod schema keeps the screenshot for a look", async () => {
    // what the real callJson does: schema.parse, and AiInvalid when it fails
    vi.mocked(callJson).mockReset().mockImplementationOnce(async (_p, schema) => {
      const r = schema.safeParse({ bubbles: [{ side: "middle", text: 1 }] });
      if (r.success) throw new Error("schema let bad output through");
      throw new AiInvalid("bad", { cause: r.error });
    });
    expect(await importShot(db, KUIH, IMAGE, NOW)).toMatchObject({ ok: 1, paused: 0 });
    const { rows } = await db.query(`select status, image_path from messages where channel = 'screenshot' and image_path = $1`, [IMAGE]);
    expect(rows).toEqual([{ status: "needs_review", image_path: IMAGE }]);
  });

  it("no customer bubbles → null", async () => {
    vi.mocked(callJson).mockReset().mockResolvedValueOnce({ contact: "Aina", bubbles: [{ side: "right", text: "ok", time: "9:01 pm", clear: true }] });
    expect(await importShot(db, KUIH, IMAGE, NOW)).toBeNull();
  });
});
