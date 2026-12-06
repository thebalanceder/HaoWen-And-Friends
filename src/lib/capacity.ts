// F11 daily capacity (plain TS rule): per item, the qty of all open orders (plus the one being checked) picked up on the same
// Malaysia day must not exceed items.daily_capacity (null = unlimited). The order that goes over is flagged.
import type { Query } from "./orders";

export type DayUse = { name: string; daily_capacity: number | null; used: number };

/** Names of items whose day total is over their capacity. */
export const fullItems = (rows: DayUse[]) =>
  rows.filter((r) => r.daily_capacity !== null && r.used > r.daily_capacity).map((r) => r.name);

/** "Ahd, 6 Dis" / "Sun, 6 Dec": the same date format as the order summary in replies.ts (B5). */
const dayText = (iso: string, locale: "ms-MY" | "en-MY") =>
  new Date(iso).toLocaleDateString(locale, { timeZone: "Asia/Kuala_Lumpur", weekday: "short", day: "numeric", month: "short" });

/** Fixed template in the shop's language, like the other drafts (U11); never sent without the seller's tap.
 *  `pickup` is the order's pickup_at. */
export const sorryFull = (names: string[], pickup: string, lang: "ms" | "en") =>
  lang === "en"
    ? `Sorry, ${names.join(", ")} is full for ${dayText(pickup, "en-MY")}. Could you pick another day?`
    : `Maaf, ${names.join(", ")} untuk ${dayText(pickup, "ms-MY")} dah penuh. Boleh pilih hari lain?`;

/** Replaces a "sorry, full" draft once its order fits again; loadDrafts adds the DB order summary under it. */
export const REOPENED_REPLY = "Baik kak, dah catat ye 😊 / Noted, thank you!";

const KL = `at time zone 'Asia/Kuala_Lumpur'`;

/** Re-check a written order: set it to over_capacity / back to open, and return the "sorry, full" draft if over. */
export async function applyCapacity(q: Query, orderId: string): Promise<{ items: string[]; draft: string | null }> {
  const { rows } = await q.query<DayUse & { day: string }>(`
    select i.name, i.daily_capacity, sum(l2.qty)::int as used, o.pickup_at::text as day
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
  const was = (await q.query<{ status: string }>(`
    update orders o set status = $2 from orders old
    where o.id = $1 and old.id = o.id and o.status in ('open', 'over_capacity') returning old.status`,
    [orderId, items.length ? "over_capacity" : "open"])).rows[0]?.status;
  // it fits now: its waiting "sorry, full" draft would turn a valid order away (B1, 6 Dec user test)
  if (was === "over_capacity" && !items.length) await q.query(`
    update messages d set text = $2
    from orders o, messages m
    where o.id = $1 and d.reply_to = m.id and d.direction = 'out' and d.status = 'draft'
      and (d.text like 'Maaf, % dah penuh.%' or d.text like 'Sorry, % is full for %')
      and m.customer_id = o.customer_id
      and (m.id = o.source_message_id -- or the change that made it full, if the customer has no other waiting order
        or (m.label = 'change' and not exists (select 1 from orders w where w.customer_id = o.customer_id and w.status = 'over_capacity')))`,
    [orderId, REOPENED_REPLY]);
  if (!items.length) return { items, draft: null };
  const lang = (await q.query<{ language: string }>(
    `select s.language from shops s join orders o on o.shop_id = s.id where o.id = $1`, [orderId])).rows[0]?.language;
  return { items, draft: sorryFull(items, rows[0].day, lang === "en" ? "en" : "ms") };
}

/** Re-check every waiting (over_capacity) order of the shop in pickup order (#159): after a cancel, a change (incl. a
 *  moved pickup, which frees its old day) or a capacity setting change. Waiting orders don't count toward the day, so each
 *  one reopened here takes room before the next is checked. Lowering a capacity never flags an already-open order. */
export async function recheckShop(q: Query, shopId: string): Promise<void> {
  const { rows } = await q.query<{ id: string }>(`
    select id from orders where shop_id = $1 and status = 'over_capacity' order by pickup_at, created_at`, [shopId]);
  for (const r of rows) await applyCapacity(q, r.id);
}

/** After `orderId` changed or was cancelled: re-check its shop's waiting orders (not only its own day). */
export async function recheckDay(q: Query, orderId: string): Promise<void> {
  const shop = (await q.query<{ shop_id: string }>(`select shop_id from orders where id = $1`, [orderId])).rows[0];
  if (shop) await recheckShop(q, shop.shop_id);
}
