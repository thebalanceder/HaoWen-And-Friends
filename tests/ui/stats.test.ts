// #102 Stats data layer on real Postgres (PGlite + schema.sql + seed.sql). Expected numbers are hand-counted
// from supabase/seed.sql (seed orders and payments are created "now", pickups are tomorrow).
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadAnalytics, loadOverview } from "@/app/(app)/stats/stats";
import { planDate } from "@/app/(app)/tonight/tonight";
import type { Db } from "@/lib/orders";

const KUIH = "a0000000-0000-4000-8000-000000000001";
const AYU = "a0000000-0000-4000-8000-000000000051";
const TODAY = () => planDate(new Date(), "today");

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

/** An order of `qty` Seri muka (RM12, cost 2.15) for Kuih Kak Ani, placed `ago` before now. */
async function order(ago: string, qty: number, channel = "paste") {
  const { rows } = await db.query<{ id: string }>(`
    insert into customers (shop_id, display_name, channel, channel_ref) values ($1, 'Test', $2, gen_random_uuid()::text)
    returning id`, [KUIH, channel]);
  const o = await db.query<{ id: string }>(`
    insert into orders (shop_id, customer_id, status, created_at) values ($1, $2, 'open', now() - $3::interval) returning id`,
    [KUIH, rows[0].id, ago]);
  await db.query(`insert into order_lines (order_id, item_id, qty, unit_price) values ($1, 'b0000000-0000-4000-8000-000000000001', $2, 12)`,
    [o.rows[0].id, qty]);
}

describe("Stats overview (today)", () => {
  it("Kuih Kak Ani matches the hand count", async () => {
    const o = await loadOverview(db, KUIH, TODAY());
    // Dina 28 + Aina 24 + Ben 36; Aina's karipap is cancelled. Pickups are tomorrow. Chloe's bahulu needs a look.
    // Unpaid: Aina 24 (unpaid) + Ben 36 (slip to check). Made to order: no stock counts.
    expect(o).toMatchObject({ orders: 3, revenue: 88, pickups: 0, look: 1, drafts: 0, unpaid: 2, unpaid_rm: 60, low_stock: 0 });
    expect(o.ai).toEqual({ messages: 0, avg_s: 0, rm_per_message: 0, paused: 0 });
    expect(o.accuracy.labelled).toBe(13); // 13 incoming messages, all labelled by the AI
  });

  it("Bundle Ayu matches the hand count", async () => {
    // Farah 25 + Gina 48, both COD unpaid; kemeja biru 1 ≤ 1 and bawal krim 1 ≤ 1 are low.
    expect(await loadOverview(db, AYU, TODAY())).toMatchObject(
      { orders: 2, revenue: 73, pickups: 0, look: 0, drafts: 0, unpaid: 2, unpaid_rm: 73, low_stock: 2 });
  });

  it("counts tomorrow's pickups on tomorrow, and never counts simulator orders or drafts", async () => {
    await order("0 hours", 9, "simulator");
    await db.query(`insert into messages (shop_id, customer_id, direction, channel, text, sent_at, status)
      values ($1, 'd0000000-0000-4000-8000-000000000001', 'out', 'simulator', 'demo', now(), 'draft')`, [KUIH]);
    const tomorrow = await loadOverview(db, KUIH, planDate(new Date(), "tomorrow"));
    expect(tomorrow).toMatchObject({ orders: 0, revenue: 0, pickups: 3, drafts: 0 });
    expect((await loadOverview(db, KUIH, TODAY())).orders).toBe(3);
  });
});

describe("Stats analytics (7 / 30 days)", () => {
  it("Kuih Kak Ani, 7 days: totals, top items, labels, payments and status split", async () => {
    const a = await loadAnalytics(db, KUIH, TODAY(), 7);
    expect(a.perDay).toHaveLength(7);
    expect(a.perDay.at(-1)).toEqual({ day: TODAY(), revenue: 88 });
    expect(a.perDay.slice(0, 6).every((d) => d.revenue === 0)).toBe(true);
    // cost: lapis 2×1.50 + karipap 2.20 + seri muka 5×2.15 = 15.95
    expect([a.revenue, a.orders, a.cost]).toEqual([88, 3, 15.95]);
    expect(a.avg).toBeCloseTo(29.33, 2);
    expect(a.profit).toBeCloseTo(72.05, 2);
    expect(a.top).toEqual([{ name: "Seri muka", qty: 5 }, { name: "Kuih lapis", qty: 2 }, { name: "Karipap", qty: 1 }]);
    expect(a.labels).toEqual({ order: 5, payment: 3, cancel: 1, change: 1, question: 2, other: 1 });
    expect(a.payments).toEqual({ matched: 1, mismatch: 1, duplicate: 1, unmatched: 0 });
    expect(a.status).toEqual({ open: 3, done: 0, cancelled: 1 });
  });

  it("Bundle Ayu, 7 days", async () => {
    const a = await loadAnalytics(db, AYU, TODAY(), 7);
    expect([a.revenue, a.orders, a.cost, a.profit]).toEqual([73, 2, 28, 45]);
    expect(a.labels).toEqual({ order: 3, cancel: 1, question: 1, other: 1 });
    expect(a.payments).toEqual({ matched: 0, mismatch: 0, duplicate: 0, unmatched: 0 });
    expect(a.status).toEqual({ open: 2, done: 0, cancelled: 1 });
  });

  it("an order 10 days ago counts in 30 days but not 7; simulator orders never count", async () => {
    await order("10 days", 4);
    await order("0 hours", 9, "simulator");
    expect((await loadAnalytics(db, KUIH, TODAY(), 7)).revenue).toBe(88);
    const month = await loadAnalytics(db, KUIH, TODAY(), 30);
    expect(month.perDay).toHaveLength(30);
    expect([month.revenue, month.orders]).toEqual([88 + 48, 4]);
    expect(month.top[0]).toEqual({ name: "Seri muka", qty: 9 });
  });
});
