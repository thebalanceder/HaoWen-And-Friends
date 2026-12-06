// P07 Tonight data layer on real Postgres (PGlite + schema.sql + seed.sql). Plan numbers are checked against
// B1's hand-worked seed-expected.json; order writes go through a stub of the fix adapter.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { OrderFixes } from "@/app/(app)/orders/fix";
import { loadTonight, pickOrder, planDate } from "@/app/(app)/tonight/tonight";
import { tomorrowMY } from "@/lib/demo";
import type { Db, Outcome } from "@/lib/orders";
import expected from "../fixtures/seed-expected.json";

const TOMORROW = () => tomorrowMY(new Date()); // seed pickups are tomorrow, Malaysia time
const KUIH = expected.kuih_kak_ani.shop_id;
const AYU = expected.bundle_ayu.shop_id;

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

const byName = <T extends { name: string }>(rows: T[], f: (r: T) => unknown) =>
  Object.fromEntries(rows.map((r) => [r.name, f(r)]));

const AINA = "d0000000-0000-4000-8000-000000000001";
const AINA_SERI_MUKA = "f0000000-0000-4000-8000-000000000002"; // 2 × Seri muka @ 12
const AINA_KARIPAP = "f0000000-0000-4000-8000-000000000003"; // 2 × Karipap @ 8 (cancelled in the seed)
const CHLOE_BAHULU = "e0000000-0000-4000-8000-000000000015"; // seed: needs_review, unknown_item
const CHLOE_RAYA = "e0000000-0000-4000-8000-000000000016"; // seed: a question, processed

/** Aina has two open orders and says "tukar jadi 3": the change can't pick one. `asString` stores ai_json the way
 *  live postgres.js writes do today (a jsonb string, not an object). */
async function ambiguousChange(asString = false): Promise<string> {
  await db.query(`update orders set status = 'open' where id = $1`, [AINA_KARIPAP]);
  const json = {
    ai: { label: "change", lines: [{ item: "seri muka", qty: 3 }], pickup: null, payment_method: null,
          change: { op: "set_qty", target: { item: null, pickup: null } }, confidence: 0.9, draft: "Ok" },
    reason: "ambiguous_order",
    candidate_order_ids: [AINA_SERI_MUKA, AINA_KARIPAP],
  };
  const { rows } = await db.query<{ id: string }>(`
    insert into messages (shop_id, customer_id, direction, channel, text, sent_at, label, label_by, ai_json, status)
    values ($1, $2, 'in', 'paste', 'eh tukar jadi 3 ye', now(), 'change', 'ai', $3::jsonb, 'needs_review') returning id`,
    [KUIH, AINA, asString ? JSON.stringify(JSON.stringify(json)) : JSON.stringify(json)]);
  return rows[0].id;
}

describe("Tonight: needs a look", () => {
  it("an ambiguous change lists each candidate order with its items and DB total", async () => {
    const id = await ambiguousChange();
    const { look } = await loadTonight(db, KUIH, TOMORROW());
    const m = look.find((l) => l.messageId === id)!;
    expect(m).toMatchObject({ customer: "Aina", text: "eh tukar jadi 3 ye", reason: "ambiguous_order" });
    expect(m.want).toEqual([{ item: "seri muka", qty: 3 }]);
    expect(m.candidates.map((c) => [c.id, c.lines.map((l) => `${l.qty} × ${l.item}`), c.total])).toEqual([
      [AINA_SERI_MUKA, ["2 × Seri muka"], 24],
      [AINA_KARIPAP, ["2 × Karipap"], 16],
    ]);
  });

  it("reads ai_json stored as a jsonb string (live data) the same way", async () => {
    const id = await ambiguousChange(true);
    const m = (await loadTonight(db, KUIH, TOMORROW())).look.find((l) => l.messageId === id)!;
    expect(m.reason).toBe("ambiguous_order");
    expect(m.candidates).toHaveLength(2);
  });

  it("other reasons are listed without candidates; settled messages are not", async () => {
    const { look } = await loadTonight(db, KUIH, TOMORROW());
    expect(look.map((l) => [l.messageId, l.reason, l.candidates.length])).toEqual([[CHLOE_BAHULU, "unknown_item", 0]]);
  });
});

describe("Tonight: to approve", () => {
  const draft = (replyTo: string, text: string, status = "draft", channel = "paste") => db.query(`
    insert into messages (shop_id, customer_id, direction, channel, text, sent_at, status, reply_to)
    select shop_id, customer_id, 'out', $4, $2, now(), $3, id from messages where id = $1`, [replyTo, text, status, channel]);

  it("lists drafts waiting on the seller with the message they answer; sent and discarded ones are not listed", async () => {
    await draft(CHLOE_RAYA, "Ya, buka!");
    await draft(CHLOE_RAYA, "old one", "discarded");
    await draft("e0000000-0000-4000-8000-000000000017", "Sama-sama", "sent");
    const { approve } = await loadTonight(db, KUIH, TOMORROW());
    expect(approve.map((a) => [a.customer, a.text, a.question, a.simulated])).toEqual([
      ["Chloe", "Ya, buka!", "kak hari raya nanti buka order tak? nak tempah banyak utk open house", false],
    ]);
  });

  it("a draft answering a Needs-a-look message is left there, not listed again (U4)", async () => {
    await draft(CHLOE_BAHULU, "Maaf, tiada bahulu. Nak seri muka?");
    const { approve, look } = await loadTonight(db, KUIH, TOMORROW());
    expect(approve).toEqual([]);
    expect(look.map((l) => l.messageId)).toEqual([CHLOE_BAHULU]);
  });

  it("simulator drafts are labelled", async () => {
    await draft(CHLOE_RAYA, "demo reply", "draft", "simulator");
    const { approve } = await loadTonight(db, KUIH, TOMORROW());
    expect(approve.map((a) => a.simulated)).toEqual([true]);
  });
});

/** Stands in for B1's order functions; records each call. */
function stubFixes(fail?: Error, outcome: Outcome = DONE) {
  const calls: string[][] = [];
  const run = (name: string) => async (_db: Db, ...args: string[]) => {
    calls.push([name, ...args]);
    if (fail) throw fail;
    return outcome;
  };
  const fixes: OrderFixes = { resolveChange: run("resolveChange"), cancelOrder: run("cancelOrder"), markDone: run("markDone") };
  return { fixes, calls };
}
const DONE: Outcome = { status: "processed", order_id: null, reason: null, candidate_order_ids: [] };

describe("Tonight: one tap picks the order", () => {
  it("tapping a candidate asks B1 to apply the change to that order", async () => {
    const id = await ambiguousChange();
    const { fixes, calls } = stubFixes();
    expect(await pickOrder(db, KUIH, id, AINA_KARIPAP, fixes)).toEqual({ ok: true });
    expect(calls).toEqual([["resolveChange", KUIH, id, AINA_KARIPAP]]);
  });

  it("an order that isn't one of the message's candidates is refused without calling B1", async () => {
    const id = await ambiguousChange();
    const { fixes, calls } = stubFixes();
    const BEN_ORDER = "f0000000-0000-4000-8000-000000000004";
    expect(await pickOrder(db, KUIH, id, BEN_ORDER, fixes)).toEqual({ ok: false, error: "refused" });
    expect(await pickOrder(db, AYU, id, AINA_KARIPAP, fixes)).toEqual({ ok: false, error: "refused" }); // other shop
    expect(await pickOrder(db, KUIH, "not-a-uuid", AINA_KARIPAP, fixes)).toEqual({ ok: false, error: "refused" });
    expect(calls).toEqual([]);
  });

  it("a candidate cancelled since is refused", async () => {
    const id = await ambiguousChange();
    await db.query(`update orders set status = 'cancelled' where id = $1`, [AINA_KARIPAP]);
    const { fixes, calls } = stubFixes();
    expect(await pickOrder(db, KUIH, id, AINA_KARIPAP, fixes)).toEqual({ ok: false, error: "refused" });
    expect(calls).toEqual([]);
  });

  it("if B1 says it still needs a look (e.g. short of stock) the tap says so; errors say failed", async () => {
    const id = await ambiguousChange();
    const short: Outcome = { status: "needs_review", order_id: null, reason: "not_enough_stock", candidate_order_ids: [AINA_KARIPAP] };
    expect(await pickOrder(db, KUIH, id, AINA_KARIPAP, stubFixes(undefined, short).fixes))
      .toEqual({ ok: false, error: "needs_look" });
    expect(await pickOrder(db, KUIH, id, AINA_KARIPAP, stubFixes(new Error("boom")).fixes))
      .toEqual({ ok: false, error: "failed" });
  });

  it("with B1's real functions, one tap resolves the ambiguous change", async () => {
    const id = await ambiguousChange();
    expect(await pickOrder(db, KUIH, id, AINA_SERI_MUKA)).toEqual({ ok: true });
    const lines = (await db.query<{ qty: number }>(`select qty from order_lines where order_id = $1`, [AINA_SERI_MUKA])).rows;
    expect(lines.map((l) => l.qty)).toEqual([3]);
    const { look } = await loadTonight(db, KUIH, TOMORROW());
    expect(look.map((l) => l.messageId)).not.toContain(id);
  });
});

describe("Tonight plan + profit (seed pickups are tomorrow)", () => {
  it("Kuih Kak Ani: make list and profit match the hand-worked seed numbers", async () => {
    const { plan } = await loadTonight(db, KUIH, TOMORROW());
    const e = expected.kuih_kak_ani;
    expect(byName(plan.make, (m) => m.qty)).toEqual(e.make);
    expect(plan.shopping.reduce((s, x) => s + x.cost, 0)).toBeCloseTo(e.shopping_spend, 2);
    expect([plan.revenue, plan.cost, plan.profit]).toEqual([e.revenue, e.cost, e.profit]);
  });

  it("Bundle Ayu (sell from stock): restock list and profit match", async () => {
    const { plan } = await loadTonight(db, AYU, TOMORROW());
    const e = expected.bundle_ayu;
    expect(plan.stock.filter((s) => s.restock).map((s) => s.name).sort()).toEqual([...e.restock].sort());
    expect([plan.revenue, plan.cost, plan.profit]).toEqual([e.revenue, e.cost, e.profit]);
  });
});

describe("planDate: which day Tonight plans", () => {
  it("in the evening it plans tomorrow's pickups", () => {
    expect(planDate(new Date("2026-12-02T20:00:00+08:00"))).toBe("2026-12-03");
  });
  it("after midnight, until 5 am, it still plans the coming morning (today)", () => {
    expect(planDate(new Date("2026-12-03T00:30:00+08:00"))).toBe("2026-12-03");
    expect(planDate(new Date("2026-12-03T05:00:00+08:00"))).toBe("2026-12-04");
  });
  it("the seller can switch to today or tomorrow", () => {
    expect(planDate(new Date("2026-12-02T20:00:00+08:00"), "today")).toBe("2026-12-02");
    expect(planDate(new Date("2026-12-03T00:30:00+08:00"), "tomorrow")).toBe("2026-12-04");
  });
});
