// P26 stock forecast (inventory agent) + P27 sales forecast: plain maths over DB rows, read-only, sends nothing.
// Sell-from-stock shops get one row per item; made-to-order shops one row per ingredient (via recipes).
// Inflow is only what the seller restocks in Settings; supplier deliveries are not predicted.
import type { Query } from "./orders";
import { buildPlan, type PlanData } from "./plan";

export type StockRow = {
  kind: "item" | "ingredient";
  id: string;
  name: string;
  unit: string;
  /** Units out per day: done + live (non-cancelled) orders created in the last 14 days, / 14. */
  avg_daily: number;
  /** Units on live orders picking up in the next `days`. */
  booked: number;
  /** Left after bookings: items.stock_qty (already net of reservations) or in_pantry − booked; may be < 0. */
  on_hand: number;
  /** on_hand / avg_daily, 1 decimal; null when nothing sells (no run-out date). */
  days_left: number | null;
  /** Whole units to buy so on_hand covers the unbooked demand of `days` plus low_stock_at. */
  restock: number;
};

const WINDOW = 14;
const r3 = (n: number) => Math.round(n * 1000) / 1000; // drop float noise

function row(kind: StockRow["kind"], id: string, name: string, unit: string,
  sold: number, booked: number, onHand: number, low: number, days: number): StockRow {
  const avg = sold / WINDOW;
  // bookings are already out of on_hand, so only demand beyond them still needs covering
  const need = Math.max(0, avg * days - booked) + low - onHand;
  return {
    kind, id, name, unit,
    avg_daily: r3(avg),
    booked: r3(booked),
    on_hand: r3(onHand),
    days_left: avg > 0 ? Math.round((Math.max(0, onHand) / avg) * 10) / 10 : null,
    restock: Math.max(0, Math.ceil(r3(need))),
  };
}

/** Per-item (stock shop) or per-ingredient (made-to-order) run-out and restock forecast for `days` ahead. */
export async function stockForecast(q: Query, shopId: string, days = 7): Promise<StockRow[]> {
  const { rows: [shop] } = await q.query<{ business_type: string }>(`select business_type from shops where id = $1`, [shopId]);
  if (!shop) throw new Error("stockForecast: shop not found");
  const { rows: items } = await q.query<{
    id: string; name: string; unit: string; stock_qty: number | null; low_stock_at: number | null; active: boolean; sold: number; booked: number;
  }>(`
    select i.id, i.name, i.unit, i.stock_qty, i.low_stock_at, i.active,
      coalesce(sum(l.qty) filter (where o.created_at >= now() - interval '${WINDOW} days'), 0)::float8 as sold,
      coalesce(sum(l.qty) filter (where o.status in ('open', 'over_capacity')
        and o.pickup_at >= now() and o.pickup_at < now() + $2 * interval '1 day'), 0)::float8 as booked
    from items i
    left join order_lines l on l.item_id = i.id
    left join orders o on o.id = l.order_id and o.status <> 'cancelled'
    where i.shop_id = $1
    group by i.id order by i.name`, [shopId, days]);

  if (shop.business_type !== "made_to_order")
    return items.filter((i) => i.active || i.sold || i.booked).map((i) =>
      row("item", i.id, i.name, i.unit, i.sold, i.booked, i.stock_qty ?? 0, i.low_stock_at ?? 0, days));

  const { rows: ings } = await q.query<{ id: string; name: string; buy_unit: string; in_pantry: string | number }>(
    `select id, name, buy_unit, in_pantry from ingredients where shop_id = $1 order by name`, [shopId]);
  const { rows: recipe } = await q.query<{ item_id: string; ingredient_id: string; qty_per_unit: string | number }>(
    `select r.item_id, r.ingredient_id, r.qty_per_unit from recipe_lines r join items i on i.id = r.item_id where i.shop_id = $1`, [shopId]);
  const item = new Map(items.map((i) => [i.id, i]));
  return ings.map((g) => {
    let sold = 0, booked = 0;
    for (const r of recipe.filter((r) => r.ingredient_id === g.id)) {
      const it = item.get(r.item_id)!;
      sold += it.sold * Number(r.qty_per_unit);
      booked += it.booked * Number(r.qty_per_unit);
    }
    // ingredients have no low_stock_at column, so no buffer
    return row("ingredient", g.id, g.name, g.buy_unit, sold, booked, Number(g.in_pantry) - booked, 0, days);
  });
}

export type SalesDay = {
  /** Malaysia (UTC+8) day, YYYY-MM-DD. */
  date: string;
  /** Revenue on live orders picking up that day (order-line prices from the DB). */
  booked: number;
  /** Expected extra revenue: same-weekday average over the last 4 weeks, minus what is already booked. */
  walk_in: number;
  revenue: number;
  cost: number;
  profit: number;
};
/** estimate: true → walk_in/revenue/profit are a guess from past sales, not a promise. false → booked only (< 1 week of history). */
export type SalesForecast = { estimate: boolean; days: SalesDay[] };

const DAY = 86_400_000;
const money = (n: number) => Math.round(n * 100) / 100;

/** Per-day booked + expected walk-in revenue and profit for `days` from today (Malaysia time). Read-only. */
export async function salesForecast(q: Query, shopId: string, days = 7): Promise<SalesForecast> {
  const { rows: [shop] } = await q.query<PlanData["shop"]>(`select business_type, lead_time_days from shops where id = $1`, [shopId]);
  if (!shop) throw new Error("salesForecast: shop not found");
  const [{ rows: items }, { rows: ingredients }, { rows: recipe_lines }, { rows: orders }, { rows: lines }] = await Promise.all([
    q.query(`select id, name, unit, unit_cost, stock_qty, low_stock_at, active from items where shop_id = $1`, [shopId]),
    q.query(`select id, name, buy_unit, cost_per_buy_unit, in_pantry from ingredients where shop_id = $1`, [shopId]),
    q.query(`select r.item_id, r.ingredient_id, r.qty_per_unit from recipe_lines r join items i on i.id = r.item_id where i.shop_id = $1`, [shopId]),
    q.query<{ id: string; status: string; pay_status: string; pickup_at: Date | string | null }>(
      `select id, status, pay_status, pickup_at from orders where shop_id = $1 and status <> 'cancelled'`, [shopId]),
    q.query<{ order_id: string; item_id: string; qty: number; unit_price: string }>(
      `select l.order_id, l.item_id, l.qty, l.unit_price from order_lines l join orders o on o.id = l.order_id
       where o.shop_id = $1 and o.status <> 'cancelled'`, [shopId]),
  ]);
  // one-day windows so buildPlan gives exactly that day's revenue/cost
  const data: PlanData = {
    shop: { ...shop, lead_time_days: 1 }, items, ingredients, recipe_lines,
    orders: orders.map((o) => ({ ...o, order_lines: lines.filter((l) => l.order_id === o.id) })),
  };

  const todayMs = Date.parse(new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10));
  const dateAt = (n: number) => new Date(todayMs + n * DAY).toISOString().slice(0, 10);
  const startOf = (n: number) => Date.parse(`${dateAt(n)}T00:00:00+08:00`);
  const past = orders.map((o) => (o.pickup_at == null ? NaN : new Date(o.pickup_at).getTime())).filter((t) => t < startOf(0));
  const first = past.length ? Math.min(...past) : Infinity;
  const estimate = first <= startOf(-7);

  return {
    estimate,
    days: Array.from({ length: days }, (_, i) => {
      const plan = buildPlan(data, dateAt(i));
      let walkIn = 0, walkProfit = 0;
      if (estimate) {
        // same weekday in the 4 most recent past weeks, only those inside the shop's history
        const weeks = [1, 2, 3, 4].map((k) => (i % 7) - 7 * k)
          .filter((n) => startOf(n + 1) > first)
          .map((n) => buildPlan(data, dateAt(n)));
        const rev = weeks.reduce((s, p) => s + p.revenue, 0);
        const prof = weeks.reduce((s, p) => s + p.profit, 0);
        walkIn = Math.max(0, money(rev / weeks.length - plan.revenue));
        walkProfit = rev ? walkIn * (prof / rev) : 0;
      }
      return {
        date: plan.date,
        booked: plan.revenue,
        walk_in: walkIn,
        revenue: money(plan.revenue + walkIn),
        cost: money(plan.cost + walkIn - walkProfit),
        profit: money(plan.profit + walkProfit),
      };
    }),
  };
}
