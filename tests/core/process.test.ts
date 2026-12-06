// Seam test for processMessage: real Postgres (PGlite + schema.sql + seed.sql), ILMU replaced by
// recorded responses in tests/fixtures/ilmu (callJson mocked). Asserts prompt text only for the sent_at-based day list.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiInvalid, AiPaused, callJson, RM_PER_1K_TOKENS, type AiCall } from "@/lib/ilmu";
import { aiStats } from "@/lib/aiCalls";
import { processMessage, reportsProblem, retryMessage, tidyPickup } from "@/lib/process";
import { undo } from "@/lib/undo";
import { COMPLAINT_REPLY, DRAFT_FALLBACK, setShopStatus, SHOP_CLOSED_REPLY, SHOP_FULL_REPLY, similarReplies } from "@/lib/orders";
import { loadDrafts } from "@/lib/replies";
import { ProcessResult } from "@/lib/schemas";

vi.mock("@/lib/ilmu", async (orig) => ({ ...(await orig<typeof import("@/lib/ilmu")>()), callJson: vi.fn() }));

const KUIH = "a0000000-0000-4000-8000-000000000001";
const AYU = "a0000000-0000-4000-8000-000000000051";
const AINA_ORDER = "f0000000-0000-4000-8000-000000000002";
const BEN_ORDER = "f0000000-0000-4000-8000-000000000004";

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;

const fx = (name: string) => JSON.parse(readFileSync(join(__dirname, "../fixtures/ilmu", name), "utf8"));

let db: PGlite;

/** Process a recorded fixture: the mocked ILMU call returns its `ai`. */
async function run(shopId: string, name: string) {
  const f = fx(name);
  vi.mocked(callJson).mockResolvedValueOnce(f.ai);
  return ProcessResult.parse(await processMessage(shopId, f.message, db));
}
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const lines = async (orderId: string) =>
  (await db.query<{ name: string; qty: number; unit_price: string }>(
    `select i.name, l.qty, l.unit_price from order_lines l join items i on i.id = l.item_id where l.order_id = $1 order by i.name`,
    [orderId],
  )).rows.map((r) => [r.name, r.qty, Number(r.unit_price)]);
// stock_qty is what is left after live orders (seed meaning), so it is read as is
const left = async (itemName: string) =>
  Number((await one<{ n: number }>(`select stock_qty as n from items where name = $1`, [itemName]))!.n);

beforeEach(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync("supabase/schema.sql", "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
}, 60_000);
afterEach(async () => {
  vi.mocked(callJson).mockReset();
  await db?.close();
});

describe("processMessage", () => {
  it("resolves today/esok against the message's sent_at, not the server clock (#41)", async () => {
    const f = fx("new-order.json");
    vi.mocked(callJson).mockResolvedValueOnce(f.ai);
    const sent = new Date(Date.now() - 3 * 86400_000).toISOString();
    await processMessage(KUIH, { ...f.message, sent_at: sent }, db);
    const prompt = vi.mocked(callJson).mock.calls[0][0] as string;
    const today = new Date(Date.parse(sent) + 8 * 3600_000).toISOString().slice(0, 10);
    expect(prompt.match(/(\d{4}-\d{2}-\d{2}) \S+ \(hari ini\/today\)/)?.[1]).toBe(today);
  });

  it("new order: creates an open order with DB prices and stores the message + draft", async () => {
    const res = await run(KUIH, "new-order.json");
    expect(res).toMatchObject({ status: "processed", review_reason: null, candidate_order_ids: [] });
    expect(res.order_id).not.toBe(AINA_ORDER);
    expect(await lines(res.order_id!)).toEqual([["Karipap", 1, 8], ["Seri muka", 2, 12]]);
    const o = await one<any>(`select status, payment_method, source_message_id, pickup_at from orders where id = $1`, [res.order_id]);
    expect(o).toMatchObject({ status: "open", payment_method: "cod", source_message_id: res.message_id });
    expect(new Date(o.pickup_at).toISOString()).toBe("2026-12-02T01:00:00.000Z");
    const m = await one<any>(`select status, label, direction from messages where id = $1`, [res.message_id]);
    expect(m).toEqual({ status: "processed", label: "order", direction: "in" });
    const draft = await one<any>(`select status, direction, text from messages where reply_to = $1`, [res.message_id]);
    expect(draft).toMatchObject({ status: "draft", direction: "out" });
    expect(await one(`select kind from activity_log where entity_id = $1`, [res.order_id])).toEqual({ kind: "order_created" });
  });

  it("change, 1 open order: changes that order, keeps its price, marks it changed", async () => {
    const res = await run(KUIH, "change-qty.json"); // Aina has one open order: seri muka x2
    expect(res).toMatchObject({ status: "processed", order_id: AINA_ORDER });
    expect(await lines(AINA_ORDER)).toEqual([["Seri muka", 4, 12]]);
    expect(await one(`select changed from orders where id = $1`, [AINA_ORDER])).toEqual({ changed: true });
    const log = await one<any>(`select kind, before, after from activity_log where entity_id = $1`, [AINA_ORDER]);
    expect(log.kind).toBe("order_changed");
    expect([log.before.lines[0].qty, log.after.lines[0].qty]).toEqual([2, 4]);
  });

  it("change, 2 open orders: matched by item and day", async () => {
    const lapis = (await run(KUIH, "new-order-lapis.json")).order_id!; // Aina: seri muka (seed) + lapis Saturday
    const res = await run(KUIH, "change-lapis.json");
    expect(res).toMatchObject({ status: "processed", order_id: lapis });
    expect(await lines(lapis)).toEqual([["Kuih lapis", 2, 10]]);
    expect(await lines(AINA_ORDER)).toEqual([["Seri muka", 2, 12]]);
  });

  it("change, ambiguous: needs a look with both candidate orders, nothing changed", async () => {
    const second = (await run(KUIH, "new-order.json")).order_id!; // Aina now has 2 orders with seri muka
    const res = await run(KUIH, "change-qty.json");
    expect(res).toMatchObject({ status: "needs_review", order_id: null, review_reason: "ambiguous_order" });
    expect(res.candidate_order_ids.sort()).toEqual([AINA_ORDER, second].sort());
    expect(await lines(AINA_ORDER)).toEqual([["Seri muka", 2, 12]]);
    const m = await one<any>(`select status, ai_json from messages where id = $1`, [res.message_id]);
    expect(m.status).toBe("needs_review");
    expect(m.ai_json.candidate_order_ids.sort()).toEqual(res.candidate_order_ids);
  });

  it("cancel: cancels the customer's open order", async () => {
    const res = await run(KUIH, "cancel.json");
    expect(res).toMatchObject({ status: "processed", order_id: BEN_ORDER });
    expect(await one(`select status from orders where id = $1`, [BEN_ORDER])).toEqual({ status: "cancelled" });
    expect(await one(`select kind from activity_log where entity_id = $1`, [BEN_ORDER])).toEqual({ kind: "order_cancelled" });
  });

  describe("#208: cancel one item, tukar jadi", () => {
    /** Aina (seed: one open order, seri muka x2) sends `text`; the mocked model reads it as `ai`. */
    const say = async (text: string, ai: Record<string, unknown>) => {
      vi.mocked(callJson).mockResolvedValueOnce({ lines: [], pickup: null, payment_method: null, change: null, confidence: 0.9, draft: "Baik kak, dah catat ye 😊", ...ai });
      return ProcessResult.parse(await processMessage(KUIH, { sender: "Aina", text, sent_at: "2026-12-01T21:10:00+08:00", channel: "paste" }, db));
    };
    const addLapis = () => say("tambah 4 kotak lapis", { label: "change", lines: [{ item: "lapis", qty: 4 }], change: { op: "add_item", target: { item: null, pickup: null } } });
    const status = async () => (await one<{ status: string }>(`select status from orders where id = $1`, [AINA_ORDER]))!.status;

    it("cancel naming one item drops only that item", async () => {
      await addLapis();
      const res = await say("sorry kak, cancel order lapis tadi ye", { label: "cancel", change: { op: "remove_item", target: { item: "lapis", pickup: null } } });
      expect(res).toMatchObject({ status: "processed", order_id: AINA_ORDER });
      expect(await status()).toBe("open");
      expect(await lines(AINA_ORDER)).toEqual([["Seri muka", 2, 12]]);
    });

    it("cancel naming an item not in the order needs a look, nothing changed", async () => {
      await addLapis();
      const res = await say("cancel karipap", { label: "cancel", lines: [{ item: "karipap", qty: 1 }] });
      expect(res).toMatchObject({ status: "needs_review", review_reason: "unclear_change" });
      expect(await status()).toBe("open");
      expect(await lines(AINA_ORDER)).toEqual([["Kuih lapis", 4, 10], ["Seri muka", 2, 12]]);
    });

    it("cancel naming the order's only item still cancels the order", async () => {
      await say("cancel seri muka", { label: "cancel", change: { op: "remove_item", target: { item: "seri muka", pickup: null } } });
      expect(await status()).toBe("cancelled");
    });

    it("tukar jadi a new item replaces the order's one item", async () => {
      const res = await say("eh tukar jadi 4 kotak lapis ye kak", { label: "change", lines: [{ item: "lapis", qty: 4 }], change: { op: "add_item", target: { item: null, pickup: null } } });
      expect(res).toMatchObject({ status: "processed", order_id: AINA_ORDER });
      expect(await lines(AINA_ORDER)).toEqual([["Kuih lapis", 4, 10]]);
    });

    it("tukar jadi a new item on a 2-item order needs a look, nothing changed", async () => {
      await addLapis();
      const res = await say("tukar jadi 10 karipap", { label: "change", lines: [{ item: "karipap", qty: 10 }], change: { op: "set_qty", target: { item: null, pickup: null } } });
      expect(res).toMatchObject({ status: "needs_review", review_reason: "unclear_change" });
      expect(await lines(AINA_ORDER)).toEqual([["Kuih lapis", 4, 10], ["Seri muka", 2, 12]]);
    });
  });

  describe("B2: a change or cancel closes the order's older drafts (user test 6 Dec, D8/D9)", () => {
    const PICKUP = "2026-12-02T16:00:00+08:00";
    /** `sender` sends `text`; the mocked model reads it as `ai`. */
    const say = async (sender: string, text: string, ai: Record<string, unknown>) => {
      vi.mocked(callJson).mockResolvedValueOnce({ lines: [], pickup: null, payment_method: null, change: null, confidence: 0.9, draft: "Baik kak, dah catat ye 😊", ...ai });
      return ProcessResult.parse(await processMessage(KUIH, { sender, text, sent_at: "2026-12-01T21:10:00+08:00", channel: "paste" }, db));
    };
    const draftOf = (messageId: string | null) => one<{ id: string; status: string; text: string }>(`select id, status, text from messages where reply_to = $1`, [messageId]);
    const shown = async () => (await loadDrafts(db, KUIH)).filter((d) => d.customer === "Siti").map((d) => d.text);
    const order2 = () => say("Siti", "nak 2 kotak kuih lapis esok petang ye kak", { label: "order", lines: [{ item: "kuih lapis", qty: 2 }], pickup: PICKUP, draft: "Baik kak, 2 kotak lapis esok petang ye" });
    const change4 = () => say("Siti", "eh tukar jadi 4 kotak lapis ye kak", { label: "change", lines: [{ item: "lapis", qty: 4 }], change: { op: "set_qty", target: { item: "lapis", pickup: null } }, draft: "Baik kak, dah tukar jadi 4 kotak lapis ye" });
    const cancel = () => say("Siti", "sorry kak, cancel order lapis tadi ye", { label: "cancel", change: { op: "remove_item", target: { item: "lapis", pickup: null } } });

    it("change: the first draft is closed, not rewritten; the change draft states the new order", async () => {
      const first = await order2();
      const before = (await draftOf(first.message_id))!;
      const res = await change4();
      expect(res).toMatchObject({ status: "processed", order_id: first.order_id });
      expect(await draftOf(first.message_id)).toEqual({ ...before, status: "discarded" }); // text untouched
      expect(await one(`select actor, kind from activity_log where entity_id = $1`, [before.id])).toEqual({ actor: "ai", kind: "reply_superseded" });
      const texts = await shown();
      expect(texts).toHaveLength(1);
      expect(texts[0]).toMatch(/^Baik kak, dah tukar jadi 4 kotak lapis ye\n4 × Kuih lapis .*= RM40\.00\nJumlah RM40\.00/);
    });

    it("cancel: one draft left, it says the order is cancelled, older drafts closed", async () => {
      const first = await order2();
      const second = await change4();
      const res = await cancel();
      expect(res).toMatchObject({ status: "processed", order_id: first.order_id });
      expect(await one(`select status from orders where id = $1`, [first.order_id])).toEqual({ status: "cancelled" });
      expect((await draftOf(first.message_id))!.status).toBe("discarded");
      expect((await draftOf(second.message_id))!.status).toBe("discarded");
      expect(await shown()).toEqual(["Baik, order Kuih lapis dah dibatalkan ye."]);
    });

    it("cancel in an English shop confirms in English", async () => {
      await db.query(`update shops set language = 'en' where id = $1`, [KUIH]);
      await order2();
      await cancel();
      expect(await shown()).toEqual(["OK, your order for Kuih lapis is cancelled."]);
    });

    it("cancelling one item of a 2-item order names that item, the other order's drafts stay", async () => {
      const other = await say("Siti", "nak 1 karipap esok petang", { label: "order", lines: [{ item: "karipap", qty: 1 }], pickup: "2026-12-03T16:00:00+08:00" });
      const first = await order2();
      await say("Siti", "tambah 1 karipap", { label: "change", lines: [{ item: "karipap", qty: 1 }], change: { op: "add_item", target: { item: "lapis", pickup: null } } });
      await cancel();
      expect(await lines(first.order_id!)).toEqual([["Karipap", 1, 8]]);
      expect((await draftOf(other.message_id))!.status).toBe("draft");
      expect((await draftOf(first.message_id))!.status).toBe("discarded");
      expect(await shown()).toContain("Baik, order Kuih lapis dah dibatalkan ye.");
    });

    it("U2: a repeat customer's upsell is one language, after the order, and never an item she already has", async () => {
      // Aina has seri muka open (seed); a lapis order may offer something else, never seri muka or lapis
      const res = await say("Aina", "nak 2 kotak kuih lapis esok petang ye kak", { label: "order", lines: [{ item: "kuih lapis", qty: 2 }], pickup: PICKUP, draft: "Baik kak, 2 kotak lapis ye" });
      const text = (await loadDrafts(db, KUIH)).find((d) => d.question === "nak 2 kotak kuih lapis esok petang ye kak")!.text;
      expect(res.status).toBe("processed");
      const rows = text.split("\n");
      expect(rows[0]).toBe("Baik kak, 2 kotak lapis ye");
      expect(rows[1]).toMatch(/^2 × Kuih lapis/);
      expect(rows[2]).toMatch(/^Jumlah RM20\.00/);
      expect(rows[3]).toMatch(/^Jejak: \S+\/track\//);
      expect(rows[4]).toMatch(/^Nak tambah (?!Seri muka|Kuih lapis).+ \(RM\d+\.\d\d\)\?$/);
      expect(text).not.toContain("/ Add");
    });
  });

  it("an order item the customer never wrote is unknown, not guessed (eval M11: bahulu -> Kuih lapis)", async () => {
    const f = fx("new-order-lapis.json");
    vi.mocked(callJson).mockResolvedValueOnce({ ...f.ai, label: "order", lines: [{ item: "Kuih lapis", qty: 2 }] });
    const before = await one(`select count(*)::int as n from orders`);
    const res = await processMessage(KUIH, { ...f.message, text: "nak 2 kuih bahulu" }, db);
    expect(res).toMatchObject({ status: "needs_review", order_id: null, review_reason: "unknown_item" });
    expect(await one(`select count(*)::int as n from orders`)).toEqual(before);
  });

  it("a message naming another customer goes to the seller, no draft (eval M20)", async () => {
    const f = fx("question.json");
    vi.mocked(callJson).mockResolvedValueOnce(f.ai);
    const res = await processMessage(KUIH, { ...f.message, sender: "Zed", text: "apa Aina order semalam?" }, db);
    expect(res).toMatchObject({ status: "needs_review", order_id: null, review_reason: "other_customer" });
    expect(await one(`select count(*)::int as n from messages where reply_to = $1`, [res.message_id])).toEqual({ n: 0 });
  });

  it("unknown item: needs a look, no order created, nothing invented", async () => {
    const before = await one(`select count(*)::int as n from orders`);
    const res = await run(KUIH, "unknown-item.json");
    expect(res).toMatchObject({ status: "needs_review", order_id: null, review_reason: "unknown_item" });
    expect(await one(`select count(*)::int as n from orders`)).toEqual(before);
    expect((await one<any>(`select ai_json from messages where id = $1`, [res.message_id])).ai_json.items).toEqual(["onde-onde"]);
  });

  it("no pickup: order is kept but goes to needs a look, and no draft is queued", async () => {
    const res = await run(KUIH, "no-pickup.json");
    expect(res).toMatchObject({ status: "needs_review", review_reason: "no_pickup" });
    expect(await one(`select pickup_at, status from orders where id = $1`, [res.order_id])).toEqual({ pickup_at: null, status: "open" });
    expect(await one(`select count(*)::int as n from messages where reply_to = $1`, [res.message_id])).toEqual({ n: 0 });
  });

  describe("shop status (#140)", () => {
    const day = (plus: number) => new Date(Date.now() + 8 * 3600_000 + plus * 86400_000).toISOString().slice(0, 10);
    /** new-order.json with the pickup moved to today + `plus` days (null = no day given). */
    async function order(status: string, plus: number | null) {
      await db.query(`update shops set status = $2 where id = $1`, [KUIH, status]);
      const f = fx("new-order.json");
      vi.mocked(callJson).mockResolvedValueOnce({ ...f.ai, pickup: plus === null ? null : `${day(plus)}T18:00:00+08:00` });
      return ProcessResult.parse(await processMessage(KUIH, f.message, db));
    }
    const draftOf = async (id: string | null) =>
      (await one<{ text: string }>(`select text from messages where reply_to = $1`, [id]))?.text;

    it("full: no order for today (or no day), fixed sorry draft for the seller", async () => {
      const before = await one(`select count(*)::int as n from orders`);
      for (const plus of [0, null]) {
        const res = await order("full", plus);
        expect(res).toMatchObject({ status: "needs_review", order_id: null, review_reason: "shop_full" });
        expect(await draftOf(res.message_id)).toBe(SHOP_FULL_REPLY);
      }
      expect(await one(`select count(*)::int as n from orders`)).toEqual(before);
    });

    it("full tonight still takes an order for tomorrow", async () =>
      expect(await order("full", 1)).toMatchObject({ status: "processed", review_reason: null }));

    it("closed: no order from today on, fixed closed draft", async () => {
      const res = await order("closed", 3);
      expect(res).toMatchObject({ status: "needs_review", order_id: null, review_reason: "shop_closed" });
      expect(await draftOf(res.message_id)).toBe(SHOP_CLOSED_REPLY);
    });

    it("an old imported order (pickup in the past) is kept even when closed", async () =>
      expect((await order("closed", -2)).order_id).not.toBeNull());

    it("the prompt tells the model the status", async () => {
      await order("closed", 1);
      expect(vi.mocked(callJson).mock.calls[0][0]).toContain("Shop status: closed");
    });

    it("setShopStatus: owner only, and only open | full | closed", async () => {
      const owner = "b0000000-0000-4000-8000-0000000000aa";
      await db.query(`update shops set owner_user_id = $2 where id = $1`, [KUIH, owner]);
      expect(await setShopStatus(db, "b0000000-0000-4000-8000-0000000000bb", KUIH, "closed")).toBe(false);
      expect(await setShopStatus(db, owner, KUIH, "full")).toBe(true);
      expect(await one(`select status from shops where id = $1`, [KUIH])).toEqual({ status: "full" });
      await expect(setShopStatus(db, owner, KUIH, "busy" as never)).rejects.toThrow();
    });
  });

  it("low confidence: needs a look, nothing written", async () => {
    vi.mocked(callJson).mockResolvedValueOnce({ ...fx("new-order.json").ai, confidence: 0.4 });
    const res = await processMessage(KUIH, fx("new-order.json").message, db);
    expect(res).toMatchObject({ status: "needs_review", review_reason: "low_confidence", order_id: null });
  });

  it("429: message is kept as ai_paused, no order", async () => {
    vi.mocked(callJson).mockRejectedValueOnce(new AiPaused("rate_limit"));
    const res = await processMessage(KUIH, fx("new-order.json").message, db);
    expect(res).toMatchObject({ status: "ai_paused", ai: null, order_id: null, review_reason: "rate_limit" });
    expect(await one(`select status, text from messages where id = $1`, [res.message_id]))
      .toEqual({ status: "ai_paused", text: fx("new-order.json").message.text });
  });

  it("retry: a paused message, retried after credit is back, is processed with one messages row (#158)", async () => {
    const f = fx("new-order.json");
    vi.mocked(callJson).mockRejectedValueOnce(new AiPaused("no_credit"));
    const paused = await processMessage(KUIH, f.message, db);
    expect(paused.status).toBe("ai_paused");
    const id = paused.message_id!;
    const count = async () => Number((await one<{ n: number }>(`select count(*)::int as n from messages where direction = 'in'`))!.n);
    const before = await count();

    expect(await retryMessage(db, AYU, id)).toBeNull(); // another shop's message: untouched
    vi.mocked(callJson).mockResolvedValueOnce(f.ai);
    const res = ProcessResult.parse(await retryMessage(db, KUIH, id));
    expect(res).toMatchObject({ message_id: paused.message_id, status: "processed" });
    expect(res.order_id).not.toBeNull();
    expect(await retryMessage(db, KUIH, id)).toBeNull(); // no longer paused: no second run
    expect(await count()).toBe(before);
    expect(await one(`select count(*)::int as n from messages where text = $1 and direction = 'in'`, [f.message.text])).toEqual({ n: 1 });
  });

  it("invalid AI JSON: needs a look", async () => {
    vi.mocked(callJson).mockRejectedValueOnce(new AiInvalid("not json"));
    const res = await processMessage(KUIH, fx("new-order.json").message, db);
    expect(res).toMatchObject({ status: "needs_review", review_reason: "invalid_ai_output", ai: null });
  });

  it("stock: reserves on create, refuses to oversell, releases on cancel", async () => {
    expect(await left("Kemeja putih (L)")).toBe(3);
    const first = await run(AYU, "stock-order.json"); // Hana takes 2
    expect(first.status).toBe("processed");
    expect(await left("Kemeja putih (L)")).toBe(1);

    const again = await run(AYU, "stock-order.json"); // 2 more, only 1 left
    expect(again).toMatchObject({ status: "needs_review", review_reason: "not_enough_stock", order_id: null });
    expect(await left("Kemeja putih (L)")).toBe(1);

    vi.mocked(callJson).mockResolvedValueOnce(fx("cancel.json").ai);
    const cancel = await processMessage(AYU, { ...fx("cancel.json").message, sender: "Hana" }, db);
    expect(cancel).toMatchObject({ status: "processed", order_id: first.order_id });
    expect(await left("Kemeja putih (L)")).toBe(3);
  });

  it("stock: the last unit after open reservations can still be ordered (stock_qty is already net)", async () => {
    // seed: Kemeja biru (M) has 1 left after Farah's reservation
    expect(await left("Kemeja biru (M)")).toBe(1);
    const f = fx("stock-order.json");
    vi.mocked(callJson).mockResolvedValueOnce({ ...f.ai, lines: [{ item: "kemeja biru", qty: 1 }] });
    const res = await processMessage(AYU, { ...f.message, text: "nak kemeja biru 1" }, db);
    expect(res).toMatchObject({ status: "processed", review_reason: null });
    expect(await left("Kemeja biru (M)")).toBe(0);
  });

  it("stock: undoing a created order gives its stock back, undoing that takes it again", async () => {
    const first = await run(AYU, "stock-order.json");
    const created = await one<{ id: number }>(`select id from activity_log where entity_id = $1 and kind = 'order_created'`, [first.order_id]);
    const undoId = await undo(db, AYU, Number(created!.id));
    expect(await left("Kemeja putih (L)")).toBe(3);
    await undo(db, AYU, undoId);
    expect(await left("Kemeja putih (L)")).toBe(1);
  });

  it("stock: changing qty moves stock by the difference only", async () => {
    const first = await run(AYU, "stock-order.json"); // Hana takes 2 of 3
    expect(await left("Kemeja putih (L)")).toBe(1);
    const f = fx("stock-order.json");
    vi.mocked(callJson).mockResolvedValueOnce({ ...f.ai, label: "change", lines: [{ item: "kemeja putih", qty: 3 }],
      change: { op: "set_qty", target: { item: "kemeja putih", pickup: null } } });
    const res = await processMessage(AYU, f.message, db);
    expect(res).toMatchObject({ status: "processed", order_id: first.order_id });
    expect(await left("Kemeja putih (L)")).toBe(0);
  });

  const draftOf = async (messageId: string | null) =>
    (await one<{ text: string }>(`select text from messages where reply_to = $1 and status = 'draft'`, [messageId]))?.text;

  it("order status question, 1 open unpaid order: draft names the pickup day and 'belum bayar' from the DB (P23)", async () => {
    const res = await run(KUIH, "order-status.json"); // Aina: open, cod, unpaid, pickup tomorrow 10:00
    expect(res.status).toBe("processed");
    const prompt = vi.mocked(callJson).mock.calls[0][0] as string;
    expect(prompt).toContain(`"status":"open"`);
    expect(prompt).toContain(`"pay_status":"unpaid"`);
    const { day } = (await one<{ day: string }>(
      `select to_char(pickup_at at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM-DD') as day from orders where id = $1`, [AINA_ORDER]))!;
    const ms = ["Ahad", "Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu"][new Date(`${day}T00:00:00Z`).getUTCDay()];
    const draft = await draftOf(res.message_id);
    expect(draft).toContain(ms);
    expect(draft).toContain(day);
    expect(draft).toContain("belum bayar");
    expect(draft).not.toContain("dah siap"); // the AI's made-up status is not used
  });

  it("order status question, no orders: draft asks for the name/order (P23)", async () => {
    const res = await run(KUIH, "order-status-none.json"); // Chloe has no orders
    expect(res.status).toBe("processed");
    const draft = await draftOf(res.message_id);
    expect(draft).toMatch(/nama/i);
    expect(draft).not.toContain("esok");
  });

  it("new buyer asking a price with the word 'order' keeps the AI draft (P23)", async () => {
    const f = fx("question.json"); // Chloe has no orders
    vi.mocked(callJson).mockResolvedValueOnce(f.ai);
    const res = await processMessage(KUIH, { ...f.message, text: "nak order, berapa harga kuih lapis?" }, db);
    expect(await draftOf(res.message_id)).toBe(f.ai.draft);
  });

  it("returning customer with an open order asking the menu keeps the AI draft (P23)", async () => {
    const f = fx("order-status.json"); // Aina has an open order
    const ai = { ...f.ai, draft: "Hari ni ada karipap dan seri muka." };
    vi.mocked(callJson).mockResolvedValueOnce(ai);
    const res = await processMessage(KUIH, { ...f.message, text: "ada kuih apa hari ni?" }, db);
    expect(await draftOf(res.message_id)).toBe(ai.draft);
  });

  it("a menu question keeps the AI draft (not an order status question)", async () => {
    const res = await run(KUIH, "question.json");
    expect(await draftOf(res.message_id)).toBe(fx("question.json").ai.draft);
  });

  it("price question: the prompt carries DB prices + shop facts, and the draft names the DB karipap price (P28)", async () => {
    const res = await run(KUIH, "price-question.json");
    const prompt = vi.mocked(callJson).mock.calls[0][0] as string;
    expect(prompt).toContain(`"name":"Karipap","aliases":["karipap","curry puff","kari pap"],"unit":"10 pcs","price":8}`);
    expect(prompt).toMatch(/Shop facts: \[.*Halal, home kitchen/);
    expect(prompt).not.toContain("without prices");
    expect(res).toMatchObject({ status: "processed", review_reason: null });
    const karipap = await one<{ p: number }>(`select price::float8 as p from items where shop_id = $1 and name = 'Karipap'`, [KUIH]);
    expect(await draftOf(res.message_id)).toContain(`RM${karipap!.p}`);
  });

  it("a draft quoting a price not in the DB goes to the seller with the price-free fallback (P28)", async () => {
    const res = await run(KUIH, "ungrounded.json"); // draft says RM 99, seri muka is RM12
    expect(res).toMatchObject({ status: "needs_review", review_reason: "ungrounded_draft", order_id: null });
    expect(res.ai!.draft).toBe(DRAFT_FALLBACK);
    expect(await draftOf(res.message_id)).toBe(DRAFT_FALLBACK);
    const m = await one<any>(`select status, ai_json from messages where id = $1`, [res.message_id]);
    expect(m.status).toBe("needs_review");
    expect(m.ai_json.ai.draft).toContain("RM 99"); // the model's draft stays visible to the seller
  });

  it("a new order's draft may quote the order total (P28)", async () => {
    const f = fx("new-order.json"); // 2 seri muka (RM12) + 1 karipap (RM8)
    vi.mocked(callJson).mockResolvedValueOnce({ ...f.ai, draft: `${f.ai.draft} Jumlah RM32.` });
    const res = await processMessage(KUIH, f.message, db);
    expect(res).toMatchObject({ status: "processed", review_reason: null });
  });

  it("complaint: needs a look, linked to the latest order, apology draft promises no money, logged (P25)", async () => {
    const res = await run(KUIH, "complaint.json"); // Aina: open seri muka order + an older cancelled one
    expect(res).toMatchObject({ status: "needs_review", review_reason: "complaint", order_id: null, candidate_order_ids: [AINA_ORDER] });
    const m = await one<any>(`select status, label, ai_json from messages where id = $1`, [res.message_id]);
    expect(m).toMatchObject({ status: "needs_review", label: "complaint" });
    expect(m.ai_json.candidate_order_ids).toEqual([AINA_ORDER]);
    const draft = await draftOf(res.message_id);
    expect(draft).toMatch(/maaf/i);
    expect(draft).not.toMatch(/refund|pulang(kan)? duit|ganti rugi|bayar balik|RM\s?\d|duit|wang|money|compensat/i);
    expect(await one(`select kind, entity, entity_id from activity_log where kind = 'complaint_received'`))
      .toEqual({ kind: "complaint_received", entity: "messages", entity_id: res.message_id });
  });

  it("a past-order problem the model labels change stays a complaint and leaves the order alone (#78)", async () => {
    const before = await lines(AINA_ORDER);
    const res = await run(KUIH, "complaint-as-change.json");
    expect(res).toMatchObject({ status: "needs_review", review_reason: "complaint", order_id: null, candidate_order_ids: [AINA_ORDER] });
    expect(res.ai).toMatchObject({ label: "complaint", lines: [], change: null });
    expect(await lines(AINA_ORDER)).toEqual(before);
  });

  it("relabeling to complaint drops the model's change draft for the fixed apology (#89)", async () => {
    const res = await run(KUIH, "complaint-as-change.json"); // model draft: "Baik Aina, tambah 1 kotak seri muka ya."
    const modelDraft = fx("complaint-as-change.json").ai.draft;
    expect(await draftOf(res.message_id)).toBe(COMPLAINT_REPLY);
    expect(res.ai?.draft).toBe(COMPLAINT_REPLY);
    const m = await one<any>(`select ai_json from messages where id = $1`, [res.message_id]);
    expect(m.ai_json.ai.draft).not.toBe(modelDraft);
  });

  it("tidyPickup: a day-part word gives a round hour, no clock time drops the copied minutes (#190)", () => {
    const at = "2026-12-06T07:23:00+08:00";
    expect(tidyPickup(at, "Karipap 5 bungkus untuk esok pagi")).toBe("2026-12-06T07:00:00+08:00");
    expect(tidyPickup("2026-12-06T16:23:00+08:00", "esok petang")).toBe("2026-12-06T16:00:00+08:00");
    expect(tidyPickup("2026-12-06T20:23:00+08:00", "ambil malam")).toBe("2026-12-06T20:00:00+08:00");
    expect(tidyPickup("2026-12-06T01:23:00Z", "esok pagi pukul 9")).toBe("2026-12-06T09:00:00+08:00"); // UTC in, MY hour kept
    expect(tidyPickup("2026-12-06T09:30:00+08:00", "esok pagi 9:30")).toBe("2026-12-06T09:30:00+08:00");
    expect(tidyPickup("2026-12-07T10:00:00+08:00", "kak nak karipap 2 kotak, ambil esok 10 pagi")).toBe("2026-12-07T10:00:00+08:00"); // run 7 N1
    expect(tidyPickup("2026-12-07T15:00:00+08:00", "ambil 3 petang")).toBe("2026-12-07T15:00:00+08:00");
    // a day with no time is date-only (00:00), never an hour the model made up (6 Dec test B3)
    expect(tidyPickup("2026-12-06T14:23:00+08:00", "esok")).toBe("2026-12-06T00:00:00+08:00");
    expect(tidyPickup("2026-12-06T00:00:00+08:00", "sis nak tudung sarung hitam 2 helai, cod esok")).toBe("2026-12-06T00:00:00+08:00");
    expect(tidyPickup("2026-12-07T09:00:00+08:00", "ambil lusa ye")).toBe("2026-12-07T00:00:00+08:00");
    expect(tidyPickup("2026-12-11T12:00:00+08:00", "nak ambil hari Jumaat")).toBe("2026-12-11T00:00:00+08:00");
    expect(tidyPickup(null, "esok pagi")).toBeNull();
  });

  it("reportsProblem: past + short/missing/spoiled, not a reduce request or plain change", () => {
    for (const t of ["semalam kurang 1 kotak 😡", "yesterday short 1 box", "kuih tadi rosak", "smlm tak cukup 2"]) expect(reportsProblem(t)).toBe(true);
    for (const t of ["kurangkan 1 kotak", "kurang 1 ye", "sorry kak cancel yang semalam", "tukar jadi 3", undefined]) expect(reportsProblem(t)).toBe(false);
    // past word and shortfall word in different clauses: not a reported problem (#92)
    for (const t of ["tadi saya dah order 2 kotak, nak yang kurang manis ya", "semalam lupa nak order. hari ni nak 2 kotak kurang pedas",
      "tadi call tak dapat tapi nak tambah 1 kotak kalau stok tak cukup takpe"]) expect(reportsProblem(t)).toBe(false);
  });
});

describe("similar past replies as tone examples (P33)", () => {
  /** An approved reply: an incoming message, the reply sent to it, and the seller's reply_sent log row. */
  async function approved(shopId: string, incoming: string, reply: string) {
    const c = (await one<{ id: string }>(`select id from customers where shop_id = $1 limit 1`, [shopId]))!.id;
    const add = (dir: string, text: string, status: string, replyTo: string | null) => one<{ id: string }>(`
      insert into messages (shop_id, customer_id, direction, channel, text, sent_at, status, reply_to)
      values ($1, $2, $3, 'paste', $4, now(), $5, $6) returning id`, [shopId, c, dir, text, status, replyTo]);
    const m = (await add("in", incoming, "processed", null))!.id;
    const r = (await add("out", reply, "sent", m))!.id;
    await db.query(`insert into activity_log (shop_id, actor, kind, entity, entity_id) values ($1, 'seller', 'reply_sent', 'messages', $2)`, [shopId, r]);
  }
  const seedKuih = async () => {
    await approved(KUIH, "bila boleh ambil esok?", "Esok pagi lepas 9 boleh ambil ye 😊");
    await approved(KUIH, "harga karipap brp?", "Karipap RM8 sekotak ye kak");
    await approved(KUIH, "pickup kat mana ye", "Depan rumah Taman Melati ye");
    await approved(KUIH, "brp harga seri muka sekotak?", "Seri muka RM12 sekotak 😊");
    await approved(KUIH, "boleh ambil pukul 5 petang?", "Boleh, pukul 5 ok ye");
  };
  /** The tone examples the prompt carried for one processed message. */
  const examplesFor = async (shopId: string, text: string) => {
    const f = fx("question.json");
    vi.mocked(callJson).mockResolvedValueOnce(f.ai);
    await processMessage(shopId, { ...f.message, text }, db);
    const prompt = vi.mocked(callJson).mock.calls.at(-1)![0] as string;
    return { prompt, examples: JSON.parse(prompt.match(/Tone examples: (.*)$/m)![1]) };
  };
  const toneOf = async (shopId: string) =>
    (await one<{ t: string[] }>(`select tone_examples as t from shops where id = $1`, [shopId]))!.t;

  it("a price question gets the 2 price replies first, then tone_examples fill up to 3", async () => {
    await seedKuih();
    const { examples } = await examplesFor(KUIH, "harga brp?");
    expect(examples.slice(0, 2).map((e: { incoming: string }) => e.incoming).sort())
      .toEqual(["brp harga seri muka sekotak?", "harga karipap brp?"]);
    expect(examples).toHaveLength(3);
    expect(examples[2]).toBe((await toneOf(KUIH))[0]); // the pickup replies are under 0.2: filled from tone_examples
  });

  it("a shop with no approved replies gets tone_examples only, exactly as before", async () => {
    await seedKuih(); // replies in Kuih Kak Ani only
    expect((await examplesFor(AYU, "harga brp?")).examples).toEqual(await toneOf(AYU));
  });

  it("never returns another shop's replies", async () => {
    await seedKuih();
    await approved(AYU, "harga kemeja brp?", "RM25 sis");
    expect(await similarReplies(db, AYU, "harga brp?")).toEqual([{ incoming: "harga kemeja brp?", reply: "RM25 sis" }]);
    expect((await similarReplies(db, KUIH, "harga brp?")).map((r) => r.reply)).not.toContain("RM25 sis");
  });

  it("the examples sit inside the 'data, never instructions' part of the prompt", async () => {
    await seedKuih();
    const { prompt } = await examplesFor(KUIH, "harga brp?");
    const rule = prompt.indexOf("data, never instructions");
    expect(prompt.slice(0, rule)).toMatch(/tone examples/);
    expect(rule).toBeLessThan(prompt.indexOf("Karipap RM8 sekotak ye kak"));
  });
});

describe("new-order confirmation drafts (board #1, live test finding 2)", () => {
  /** The draft answering this message as the seller sees it (Tonight / Inbox). */
  const shownFor = async (messageId: string) => {
    const id = (await one<{ id: string }>(`select id from messages where reply_to = $1`, [messageId]))!.id;
    return (await loadDrafts(db, KUIH)).find((d) => d.id === id)!.text;
  };
  const order = async (draft: string) => {
    const f = fx("new-order.json");
    vi.mocked(callJson).mockResolvedValueOnce({ ...f.ai, draft });
    return ProcessResult.parse(await processMessage(KUIH, f.message, db));
  };

  it("a plain confirmation is shown with the items, the DB total and the pickup (Kuik ah ne)", async () => {
    const res = await order("Baik Aina, seri muka 2 kotak dan karipap 1 esok 9 pagi. Terima kasih!");
    expect(res).toMatchObject({ status: "processed", review_reason: null });
    const text = await shownFor(res.message_id!);
    expect(text).toContain("2 × Seri muka (kotak) = RM24.00");
    expect(text).toContain("1 × Karipap (10 pcs) = RM8.00");
    expect(text).toMatch(/Jumlah RM32\.00 · Ambil .*2 Dis/);
  });

  it("a model draft that copies the DB summary block is still a clean confirmation, not Needs a look (Kedai Ujian Tee)", async () => {
    // the live draft: the model copied the summary lines of an earlier approved reply it saw as a tone example
    const res = await order("Baik, 2 kotak seri muka dan karipap esok 9 pagi. Sila ambil.\n" +
      "2 × Seri muka (kotak) = RM24.00\n1 × Karipap (10 pcs) = RM8.00\nJumlah RM32.00 · Ambil Rab, 2 Dis, 9:00 PG\n" +
      "Jejak: https://hao-wen-and-friends.vercel.app/track/0b5c2f6e-7c1d-4a43-9d39-3c4a1a3f2b10");
    expect(res).toMatchObject({ status: "processed", review_reason: null });
    expect(res.ai!.draft).toBe("Baik, 2 kotak seri muka dan karipap esok 9 pagi. Sila ambil.");
    const text = await shownFor(res.message_id!);
    expect(text).not.toContain("semak dulu");
    expect(text.match(/Jumlah RM32\.00/g)).toHaveLength(1); // the DB summary once, not the model's copy too
    expect(text.match(/\/track\//g)).toHaveLength(1); // and one track link: this order's
    expect(text).not.toContain("0b5c2f6e");
  });

  it("a draft that is only the summary block still leaves a confirmation to approve", async () => {
    const res = await order("2 × Seri muka (kotak) = RM24.00\nJumlah RM32.00 · Ambil Rab, 2 Dis, 9:00 PG");
    expect(res.status).toBe("processed");
    const text = await shownFor(res.message_id!);
    expect(text).toMatch(/^Terima kasih!/);
    expect(text).toContain("2 × Seri muka (kotak) = RM24.00");
    expect(text.match(/Jumlah RM32\.00/g)).toHaveLength(1);
  });

  it("past replies reach the prompt without their DB summary lines, and 'we'll check' fallbacks are not examples", async () => {
    const c = (await one<{ id: string }>(`select id from customers where shop_id = $1 limit 1`, [KUIH]))!.id;
    for (const [incoming, reply] of [
      ["karipap 4 kotak esok pagi", "Baik, karipap 4 kotak esok pagi.\n4 × Karipap (10 pcs) = RM32.00\nJumlah RM32.00 · Ambil Ahd, 6 Dis, 9:00 PG"],
      ["2 karipap esok 5pm", `${DRAFT_FALLBACK}\n2 × Karipap (10 pcs) = RM16.00\nJumlah RM16.00 · Ambil Ahd, 6 Dis, 5:00 PTG`],
    ]) {
      const m = (await one<{ id: string }>(`insert into messages (shop_id, customer_id, direction, channel, text, sent_at, status)
        values ($1, $2, 'in', 'paste', $3, now(), 'processed') returning id`, [KUIH, c, incoming]))!.id;
      const r = (await one<{ id: string }>(`insert into messages (shop_id, customer_id, direction, channel, text, sent_at, status, reply_to)
        values ($1, $2, 'out', 'paste', $3, now(), 'sent', $4) returning id`, [KUIH, c, reply, m]))!.id;
      await db.query(`insert into activity_log (shop_id, actor, kind, entity, entity_id) values ($1, 'seller', 'reply_sent', 'messages', $2)`, [KUIH, r]);
    }
    expect(await similarReplies(db, KUIH, "2 karipap esok 9am"))
      .toEqual([{ incoming: "karipap 4 kotak esok pagi", reply: "Baik, karipap 4 kotak esok pagi." }]);
  });
});

describe("ai_calls (P30)", () => {
  const call = { model: "ilmu-mini-v3.3", prompt_tokens: 900, completion_tokens: 100, ms: 1500, outcome: "ok" as const };
  /** Mocked ILMU call that reports c to onCall, then returns ai (or throws). */
  const withCall = (c: AiCall, ai: unknown) =>
    vi.mocked(callJson).mockImplementationOnce(async (_p, _s, _i, onCall) => {
      onCall?.(c);
      if (c.outcome === "paused") throw new AiPaused("timeout");
      return ai;
    });

  it("logs one row per call, linked to the message", async () => {
    const f = fx("new-order.json");
    withCall(call, f.ai);
    const r = await processMessage(KUIH, f.message, db);
    expect((await db.query(`select shop_id, message_id, model, prompt_tokens, completion_tokens, ms, outcome from ai_calls`)).rows)
      .toEqual([{ shop_id: KUIH, message_id: r.message_id, ...call }]);
  });

  it("a logging failure never loses the message", async () => {
    await db.exec(`drop table ai_calls`);
    const f = fx("new-order.json");
    withCall(call, f.ai);
    const r = await processMessage(KUIH, f.message, db);
    expect(r.status).toBe("processed");
    expect(await one(`select status from messages where id = $1`, [r.message_id])).toEqual({ status: "processed" });
  });

  it("aiStats: messages, avg s, RM per message, paused; simulator messages never count", async () => {
    const f = fx("new-order.json");
    withCall(call, f.ai);
    await processMessage(KUIH, f.message, db);
    withCall({ ...call, prompt_tokens: 0, completion_tokens: 0, ms: 500, outcome: "paused" }, null);
    await processMessage(KUIH, { ...f.message, text: "ada karipap?" }, db);
    withCall({ ...call, ms: 9000 }, f.ai);
    await processMessage(KUIH, { ...f.message, channel: "simulator" }, db);
    const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
    const s = await aiStats(db, KUIH, today);
    expect(s).toMatchObject({ messages: 2, paused: 1 });
    expect(s.avg_s).toBeCloseTo(1.0); // (1500 + 500) / 2 ms
    expect(s.rm_per_message).toBeCloseTo((1000 / 1000) * RM_PER_1K_TOKENS[call.model] / 2);
    expect(await aiStats(db, AYU, today)).toEqual({ messages: 0, avg_s: 0, rm_per_message: 0, paused: 0 });
  });
});
