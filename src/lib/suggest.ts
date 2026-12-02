// P24 suggest another item (plain TS rule): up to 2 active, in-stock, not-full items, ranked by what this
// customer bought before, then the shop's best sellers this week. Names and prices come from the DB.
import type { Query } from "./orders";

export type Suggestion = { id: string; name: string; price: number };

const KL = `at time zone 'Asia/Kuala_Lumpur'`;

/** `pickup` is the day used for the not-full check (default today, Malaysia time). */
export async function suggestItems(
  q: Query, shopId: string, customerId: string, exclude: string[], pickup: string | null = null,
): Promise<Suggestion[]> {
  const sold = (where: string) => `coalesce((select sum(l.qty) from order_lines l join orders o on o.id = l.order_id
    where l.item_id = i.id and o.status <> 'cancelled' and ${where}), 0)`;
  return (await q.query<Suggestion>(`
    select i.id, i.name, i.price::float8 as price from items i
    where i.shop_id = $1 and i.active and not (i.id = any($3::uuid[]))
      and (i.stock_qty is null or i.stock_qty > 0)
      and (i.daily_capacity is null or ${sold(`(o.pickup_at ${KL})::date = (coalesce($4::timestamptz, now()) ${KL})::date`)} < i.daily_capacity)
    order by ${sold("o.customer_id = $2")} desc, ${sold("o.created_at > now() - interval '7 days'")} desc, i.name
    limit 2`, [shopId, customerId, exclude, pickup])).rows;
}

/** One reply line naming the suggestions with their DB price; "" when there are none. */
export const offer = (s: Suggestion[]) => {
  const names = s.map((x) => `${x.name} (RM${x.price.toFixed(2)})`).join(" / ");
  return s.length ? ` Ada ${names}, nak ambil yang ni? / We have ${names}, would you like that instead?` : "";
};
