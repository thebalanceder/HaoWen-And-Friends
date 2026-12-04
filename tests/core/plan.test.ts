// dayPlan maths against the real seed (PGlite + schema.sql + seed.sql), checked against the
// hand-worked totals in seed-expected.json.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildPlan, type PlanData } from "../../src/lib/plan";
import { PlanResult } from "../../src/lib/schemas";
import expected from "../fixtures/seed-expected.json";

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
`;

let db: PGlite;
let tomorrow: string; // seed pickups are tomorrow, Malaysia time

/** Same rows the dayPlan loader reads through supabase-js. */
async function load(shopId: string): Promise<PlanData> {
  const q = async (sql: string) => (await db.query<any>(sql, [shopId])).rows;
  const [shop] = await q(`select business_type, lead_time_days from shops where id = $1`);
  const orders = await q(`select id, status, pay_status, pickup_at from orders where shop_id = $1 and status <> 'cancelled'`);
  const lines = await q(`select l.* from order_lines l join orders o on o.id = l.order_id where o.shop_id = $1`);
  return {
    shop,
    items: await q(`select * from items where shop_id = $1`),
    ingredients: await q(`select * from ingredients where shop_id = $1`),
    recipe_lines: await q(`select r.* from recipe_lines r join items i on i.id = r.item_id where i.shop_id = $1`),
    orders: orders.map((o) => ({ ...o, order_lines: lines.filter((l) => l.order_id === o.id) })),
  };
}
const byName = <T extends { name: string }>(rows: T[], f: (r: T) => unknown) =>
  Object.fromEntries(rows.map((r) => [r.name, f(r)]));

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync("supabase/schema.sql", "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  tomorrow = (await db.query<{ d: string }>(
    `select to_char((now() at time zone 'Asia/Kuala_Lumpur')::date + 1, 'YYYY-MM-DD') as d`)).rows[0].d;
}, 60_000);
afterAll(() => db?.close());

describe("dayPlan — Kuih Kak Ani (made to order)", () => {
  const e = expected.kuih_kak_ani;
  let plan: PlanResult;
  beforeAll(async () => {
    plan = PlanResult.parse(buildPlan(await load(e.shop_id), tomorrow));
  });

  it("make totals skip the cancelled order", () => {
    expect(byName(plan.make, (m) => m.qty)).toEqual(e.make);
    expect(plan.stock).toEqual([]);
    expect(plan.no_pickup_order_ids).toEqual([]);
  });

  it("shopping list = recipes − pantry, rounded up to whole buy units", () => {
    const toBuy = e.ingredients.filter((i) => i.buy > 0);
    expect(byName(plan.shopping, (s) => [s.need, s.buy_unit])).toEqual(byName(toBuy, (i) => [i.buy, i.buy_unit]));
    // 1 santan 3.20 + 1 pandan 1.75 + 2 telur × 0.50 + 1 kentang 4.00
    expect(plan.shopping.reduce((s, x) => s + x.cost, 0)).toBeCloseTo(e.shopping_spend, 2);
  });

  it("revenue, cost, profit", () => {
    expect(plan.revenue).toBe(e.revenue);
    expect(plan.cost).toBe(e.cost);
    expect(plan.profit).toBe(e.profit);
  });

  it("outside the lead-time window the plan is empty", async () => {
    const empty = buildPlan(await load(e.shop_id), "2000-01-01");
    expect([empty.make, empty.shopping, empty.revenue]).toEqual([[], [], 0]);
  });
});

describe("dayPlan — Bundle Ayu (sell from stock)", () => {
  const e = expected.bundle_ayu;
  let plan: PlanResult;
  beforeAll(async () => {
    plan = PlanResult.parse(buildPlan(await load(e.shop_id), tomorrow));
  });

  it("reserved / left (stock_qty is already net) / restock", () => {
    expect(byName(plan.stock.filter((s) => s.reserved > 0), (s) => s.reserved)).toEqual(e.reserved);
    expect(byName(plan.stock, (s) => s.left)).toEqual(e.left);
    expect(plan.stock.filter((s) => s.restock).map((s) => s.name).sort()).toEqual([...e.restock].sort());
    expect([plan.make, plan.shopping]).toEqual([[], []]);
  });

  it("revenue, cost, profit", () => {
    expect([plan.revenue, plan.cost, plan.profit]).toEqual([e.revenue, e.cost, e.profit]);
  });
});

describe("dayPlan — no pickup", () => {
  it("orders without pickup_at are flagged and left out of the totals", async () => {
    const data = await load(expected.kuih_kak_ani.shop_id);
    const o = data.orders[0];
    data.orders[0] = { ...o, pickup_at: null };
    const plan = buildPlan(data, tomorrow);
    expect(plan.no_pickup_order_ids).toEqual([o.id]);
    expect(plan.revenue).toBeLessThan(expected.kuih_kak_ani.revenue);
  });
});

describe("dayPlan — Tonight figures (#146)", () => {
  const e = expected.kuih_kak_ani;
  const plus = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

  it("order_count skips the cancelled order; unpaid_count counts unpaid and check", async () => {
    const plan = PlanResult.parse(buildPlan(await load(e.shop_id), tomorrow));
    expect([plan.order_count, plan.unpaid_count]).toEqual([3, 2]); // paid, unpaid, check (+1 cancelled)
  });

  it("previous_profit is the same window a week earlier, null when it had no orders", async () => {
    const data = await load(e.shop_id);
    const next = PlanResult.parse(buildPlan(data, plus(tomorrow, 7)));
    expect(next.previous_profit).toBe(e.profit);
    expect(next.order_count).toBe(0);
    expect(buildPlan(data, "2000-01-01").previous_profit).toBeNull();
  });
});
