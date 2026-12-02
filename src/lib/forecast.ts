// P26 stock forecast (inventory agent): plain maths over DB rows, read-only, sends nothing.
// Sell-from-stock shops get one row per item; made-to-order shops one row per ingredient (via recipes).
// Inflow is only what the seller restocks in Settings; supplier deliveries are not predicted.
import type { Query } from "./orders";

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
