// F11 daily capacity: pure rule + seam test through processMessage (PGlite + schema.sql + seed.sql, ILMU mocked).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callJson } from "@/lib/ilmu";
import { fullItems, recheckShop, sorryFull } from "@/lib/capacity";
import { cancelOrder } from "@/lib/orderActions";
import { buildPlan } from "@/lib/plan";
import { processMessage } from "@/lib/process";
import { loadDrafts } from "@/lib/replies";
import { loadPlanData } from "@/app/(app)/tonight/tonight";
import { ProcessResult } from "@/lib/schemas";

vi.mock("@/lib/ilmu", async (orig) => ({ ...(await orig<typeof import("@/lib/ilmu")>()), callJson: vi.fn() }));

const KUIH = "a0000000-0000-4000-8000-000000000001";
const SAT = "2027-01-09T10:00:00+08:00"; // a day with no seeded orders; seri muka capacity is 60
const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;
const base = JSON.parse(readFileSync(join(__dirname, "../fixtures/ilmu", "new-order.json"), "utf8"));

let db: PGlite;
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];

/** Customer `sender` orders `qty` seri muka for `pickup`. */
async function order(sender: string, qty: number, pickup: string | null = SAT) {
  vi.mocked(callJson).mockResolvedValueOnce({ ...base.ai, lines: [{ item: "seri muka", qty }], pickup });
  return ProcessResult.parse(await processMessage(KUIH, { ...base.message, sender }, db));
}
async function setQty(sender: string, qty: number) {
  vi.mocked(callJson).mockResolvedValueOnce({
    ...base.ai, label: "change", lines: [{ item: "seri muka", qty }], pickup: null,
    change: { op: "set_qty", target: { item: "seri muka", pickup: null } }, draft: "Baik, dah tukar.",
  });
  return ProcessResult.parse(await processMessage(KUIH, { ...base.message, sender }, db));
}
const status = async (id: string) => (await one<{ status: string }>(`select status from orders where id = $1`, [id]))!.status;
const draft = async (messageId: string) =>
  (await one<{ text: string; status: string }>(`select text, status from messages where reply_to = $1`, [messageId]));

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

describe("fullItems", () => {
  it("flags only items whose day total is over a set capacity", () => {
    expect(fullItems([
      { name: "A", daily_capacity: 10, used: 10 },
      { name: "B", daily_capacity: 10, used: 11 },
      { name: "C", daily_capacity: null, used: 999 },
    ])).toEqual(["B"]);
  });
});

describe("capacity in processMessage", () => {
  it("order up to capacity is open; the order that goes over is flagged with a 'sorry, full' draft", async () => {
    const first = await order("Zed", 60);
    expect(await status(first.order_id!)).toBe("open");
    expect((await draft(first.message_id!))!.text).toBe(base.ai.draft);

    const second = await order("Yan", 1);
    expect(second).toMatchObject({ status: "processed" });
    expect(await status(second.order_id!)).toBe("over_capacity");
    const d = (await draft(second.message_id!))!;
    expect(d.status).toBe("draft"); // never sent without the seller's tap
    expect(d.text).toMatch(/penuh/);
    expect(d.text).toMatch(/Seri muka/);
    expect(await status(first.order_id!)).toBe("open");
  });

  it("another day does not count", async () => {
    await order("Zed", 60);
    const other = await order("Yan", 60, "2027-01-10T10:00:00+08:00");
    expect(await status(other.order_id!)).toBe("open");
  });

  it("null capacity is unlimited", async () => {
    await db.query(`update items set daily_capacity = null where name = 'Seri muka'`);
    const res = await order("Zed", 1000);
    expect(await status(res.order_id!)).toBe("open");
  });

  it("cancelled orders do not count", async () => {
    const first = await order("Zed", 60);
    await db.query(`update orders set status = 'cancelled' where id = $1`, [first.order_id]);
    const res = await order("Yan", 60);
    expect(await status(res.order_id!)).toBe("open");
  });

  it("a change that goes over flags the order; changing back down reopens it", async () => {
    const zed = (await order("Zed", 50)).order_id!;
    await order("Yan", 10);
    const up = await setQty("Zed", 55);
    expect(up.order_id).toBe(zed);
    expect(await status(zed)).toBe("over_capacity");
    expect((await draft(up.message_id!))!.text).toMatch(/penuh/);

    const down = await setQty("Zed", 50);
    expect(await status(zed)).toBe("open");
    expect((await draft(down.message_id!))!.text).toBe("Baik, dah tukar.");
  });

  it("a no-pickup order on a full day is not flagged; set_pickup to that day flags it", async () => {
    await order("Zed", 60);
    const res = await order("Yan", 5, null);
    expect(res).toMatchObject({ status: "needs_review", review_reason: "no_pickup" });
    expect(await status(res.order_id!)).toBe("open");

    vi.mocked(callJson).mockResolvedValueOnce({
      ...base.ai, label: "change", lines: [], pickup: SAT,
      change: { op: "set_pickup", target: { item: "seri muka", pickup: null } }, draft: "Baik, dah tukar.",
    });
    const moved = ProcessResult.parse(await processMessage(KUIH, { ...base.message, sender: "Yan" }, db));
    expect(moved.order_id).toBe(res.order_id);
    expect(await status(res.order_id!)).toBe("over_capacity");
    expect((await draft(moved.message_id!))!.text).toMatch(/penuh/);
  });
  it("cancelling an order on a full day reopens the day's waiting order (#159)", async () => {
    const zed = (await order("Zed", 60)).order_id!;
    const yan = (await order("Yan", 5)).order_id!;
    expect(await status(yan)).toBe("over_capacity");
    await cancelOrder(db, KUIH, zed);
    expect(await status(yan)).toBe("open");
  });

  it("reducing an order on a full day reopens the day's waiting order (#159)", async () => {
    await order("Zed", 60);
    const yan = (await order("Yan", 5)).order_id!;
    expect(await status(yan)).toBe("over_capacity");
    await setQty("Zed", 55);
    expect(await status(yan)).toBe("open");
  });

  it("an over-capacity order does not use up the day (#204)", async () => {
    await db.query(`update items set daily_capacity = 20 where name = 'Seri muka'`);
    expect(await status((await order("Aminah", 3)).order_id!)).toBe("open");
    expect(await status((await order("Hafiz", 18)).order_id!)).toBe("over_capacity");
    const farah = await order("Farah", 1);
    expect(await status(farah.order_id!)).toBe("open");
    expect((await draft(farah.message_id!))!.text).not.toMatch(/penuh/);
  });

  it("a waiting order that still doesn't fit stays waiting", async () => {
    await order("Zed", 60);
    const yan = (await order("Yan", 5)).order_id!;
    await setQty("Zed", 58);
    expect(await status(yan)).toBe("over_capacity");
  });
});

describe("6 Dec user test", () => {
  // Farah's 1 box was flagged before #209 (when waiting orders still held room) and never re-checked
  async function staleFarah() {
    await db.query(`update items set daily_capacity = 20 where name = 'Seri muka'`);
    await order("Aminah", 3);
    const farah = await order("Farah", 1);
    await db.query(`update orders set status = 'over_capacity' where id = $1`, [farah.order_id]);
    await db.query(`update messages set text = $2 where reply_to = $1`, [farah.message_id, sorryFull(["Seri muka"], SAT, "ms")]);
    return farah;
  }
  const farahDraft = async () => (await loadDrafts(db, KUIH)).find((d) => d.customer === "Farah")!.text;

  it("B1: the next re-check reopens a stale waiting order that fits and swaps its 'full' draft for a confirmation", async () => {
    const farah = await staleFarah();
    await recheckShop(db, KUIH);
    expect(await status(farah.order_id!)).toBe("open");
    expect(await farahDraft()).toMatch(/dah catat/);
    expect(await farahDraft()).toMatch(/Jumlah RM/);
    expect(await farahDraft()).not.toMatch(/penuh/);
  });

  it("B1: the data migration reopens stale rows the same way", async () => {
    const farah = await staleFarah();
    await db.exec(readFileSync("supabase/migrations/20261209_recheck_over_capacity.sql", "utf8"));
    expect(await status(farah.order_id!)).toBe("open");
    expect(await farahDraft()).toMatch(/dah catat/);
    expect(await farahDraft()).not.toMatch(/penuh/);
  });

  it("B1: moving an order to another day frees its old day for the waiting order", async () => {
    await order("Zed", 60);
    const yan = (await order("Yan", 5)).order_id!;
    vi.mocked(callJson).mockResolvedValueOnce({
      ...base.ai, label: "change", lines: [], pickup: "2027-01-10T10:00:00+08:00",
      change: { op: "set_pickup", target: { item: "seri muka", pickup: null } }, draft: "Baik, dah tukar.",
    });
    await processMessage(KUIH, { ...base.message, sender: "Zed" }, db);
    expect(await status(yan)).toBe("open");
  });

  it("B5: the BM 'full' draft names the day like other drafts, not in English", async () => {
    await order("Zed", 60);
    const d = (await draft((await order("Yan", 1)).message_id!))!.text;
    expect(d).toMatch(/untuk Sab, 9 Jan dah penuh/);
    expect(d).not.toMatch(/Saturday/);
  });

  it("U11 (run 6): the 'full' draft is in one language, the shop's, like the other drafts", async () => {
    await order("Zed", 60);
    expect((await draft((await order("Yan", 1)).message_id!))!.text).not.toMatch(/Sorry|full for/);
    await db.query(`update shops set language = 'en' where id = $1`, [KUIH]);
    const en = (await draft((await order("Xin", 1)).message_id!))!.text;
    expect(en).toMatch(/^Sorry, Seri muka is full for Sat, 9 Jan\./);
    expect(en).not.toMatch(/Maaf|penuh/);
  });

  it("U11: an English 'full' draft is still swapped for a confirmation once its order fits", async () => {
    await db.query(`update shops set language = 'en' where id = $1`, [KUIH]);
    await order("Zed", 60);
    const yan = await order("Yan", 5);
    expect((await draft(yan.message_id!))!.text).toMatch(/is full for/);
    await setQty("Zed", 50);
    expect(await status(yan.order_id!)).toBe("open");
    expect((await draft(yan.message_id!))!.text).not.toMatch(/full/);
  });
});

describe("#192 an over-capacity order", () => {
  it("its 'full' draft quotes no total, and Tonight leaves it out of make and revenue", async () => {
    await order("Zed", 60);
    await order("Yan", 5);
    const drafts = await loadDrafts(db, KUIH);
    expect(drafts.find((d) => d.customer === "Yan")!.text).not.toMatch(/Jumlah|Total|=/);
    expect(drafts.find((d) => d.customer === "Zed")!.text).toMatch(/Jumlah RM/); // open orders still get one

    const plan = buildPlan(await loadPlanData(db, KUIH), "2027-01-09");
    expect(plan.make.find((m) => m.name === "Seri muka")?.qty).toBe(60);
    expect([plan.order_count, plan.over_capacity, plan.pending_review]).toEqual([1, 1, 0]);
  });
});
