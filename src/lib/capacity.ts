// F11 daily capacity (plain TS rule): per item, the qty of all open orders (plus the one being checked) picked up on the same
// Malaysia day must not exceed items.daily_capacity (null = unlimited). The order that goes over is flagged.
import type { Query } from "./orders";

export type DayUse = { name: string; daily_capacity: number | null; used: number };

/** Names of items whose day total is over their capacity. */
export const fullItems = (rows: DayUse[]) =>
  rows.filter((r) => r.daily_capacity !== null && r.used > r.daily_capacity).map((r) => r.name);

/** Fixed template; never sent without the seller's tap. */
export const sorryFull = (names: string[], day: string) =>
  `Maaf, ${names.join(", ")} untuk ${day} dah penuh. Boleh pilih hari lain? / Sorry, ${names.join(", ")} is full for ${day}. Could you pick another day?`;

const KL = `at time zone 'Asia/Kuala_Lumpur'`;

/** Re-check a written order: set it to over_capacity / back to open, and return the "sorry, full" draft if over. */
export async function applyCapacity(q: Query, orderId: string): Promise<{ items: string[]; draft: string | null }> {
  const { rows } = await q.query<DayUse & { day: string }>(`
    select i.name, i.daily_capacity, sum(l2.qty)::int as used, to_char(o.pickup_at ${KL}, 'FMDay DD/MM') as day
    from orders o
    join order_lines l on l.order_id = o.id
    join items i on i.id = l.item_id and i.daily_capacity is not null
    join order_lines l2 on l2.item_id = i.id
    join orders o2 on o2.id = l2.order_id
      and (o2.status not in ('cancelled', 'over_capacity') or o2.id = o.id) -- waiting orders don't hold room (#204)
      and (o2.pickup_at ${KL})::date = (o.pickup_at ${KL})::date
    where o.id = $1 and o.pickup_at is not null
    group by i.id, o.pickup_at order by i.name`, [orderId]);
  // every row is this one order's pickup day (no pickup → no rows), so rows[0].day is safe
  const items = fullItems(rows);
  await q.query(`update orders set status = $2 where id = $1 and status in ('open', 'over_capacity')`,
    [orderId, items.length ? "over_capacity" : "open"]);
  return { items, draft: items.length ? sorryFull(items, rows[0].day) : null };
}

/** After `orderId` frees room on its pickup day (cancel, reduce), re-check that day's waiting orders in pickup order (#159).
 *  Waiting orders don't count toward the day, so each one reopened here takes room before the next is checked. */
export async function recheckDay(q: Query, orderId: string): Promise<void> {
  const { rows } = await q.query<{ id: string }>(`
    select w.id from orders o
    join orders w on w.shop_id = o.shop_id and w.id <> o.id and w.status = 'over_capacity'
      and (w.pickup_at ${KL})::date = (o.pickup_at ${KL})::date
    where o.id = $1 order by w.pickup_at, w.created_at`, [orderId]);
  for (const r of rows) await applyCapacity(q, r.id);
}
