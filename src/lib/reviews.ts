// Reviews (Tee, run 7). The ask goes out right after the seller's own tap that sends the Collected notice through
// Telegram; the customer taps 1-5 stars, then may type a comment or skip. One reviews row per order: never asked twice.
import type { Query } from "./orders";

export const SKIP = "Langkau / Skip";
export const STAR_BUTTONS = [1, 2, 3, 4, 5].map((n) => "⭐".repeat(n));
const STARS_KEYBOARD = {
  reply_markup: { keyboard: [STAR_BUTTONS.map((text) => ({ text })), [{ text: SKIP }]], resize_keyboard: true, one_time_keyboard: true },
};
const SKIP_KEYBOARD = { reply_markup: { keyboard: [[{ text: SKIP }]], resize_keyboard: true, one_time_keyboard: true } };
const MENU_KEYBOARD = { reply_markup: { keyboard: [[{ text: "Menu" }]], resize_keyboard: true, is_persistent: true } };

export type Send = (chatId: string, text: string, extra?: { reply_markup?: unknown }) => Promise<unknown>;

/** After the Collected notice reached a Telegram customer: ask for stars once. False when this order was asked before. */
export async function askReview(q: Query, shopId: string, orderId: string, chatId: string, send: Send): Promise<boolean> {
  const row = (await q.query<{ customer_id: string }>(`
    insert into reviews (order_id, shop_id, customer_id)
    select id, shop_id, customer_id from orders where id = $1 and shop_id = $2 and status = 'done'
    on conflict (order_id) do nothing returning customer_id`, [orderId, shopId])).rows[0];
  if (!row) return false;
  await q.query(`update customers set bot_state = $2 where id = $1`, [row.customer_id, `review:${orderId}`]);
  await send(chatId, "Macam mana pesanan anda? Tekan 1 hingga 5 bintang. / How was your order? Tap 1 to 5 stars.", STARS_KEYBOARD);
  return true;
}

/** "⭐⭐⭐⭐", "4", "4 bintang" -> 4; anything else null. */
export function starsOf(text: string): number | null {
  const t = text.trim();
  const stars = [...t].filter((ch) => ch === "⭐").length;
  if (stars >= 1 && stars <= 5 && t.replace(/⭐|️/g, "").trim() === "") return stars;
  const n = t.match(/^([1-5])\s*(?:\/\s*5|bintang|stars?)?$/i)?.[1];
  return n ? Number(n) : null;
}

/** The customer's answer while the bot waits on a review (bot_state review:/comment:). False: not a review answer,
 *  so the state is dropped and the message is handled as usual (easy to skip by just writing something else). */
export async function reviewReply(
  q: Query, customer: { id: string; bot_state: string | null }, text: string, chatId: string, send: Send,
): Promise<boolean> {
  const [, step, orderId] = customer.bot_state?.match(/^(review|comment):(.+)$/) ?? [];
  if (!step) return false;
  await q.query(`update customers set bot_state = null where id = $1`, [customer.id]);
  const skip = text.trim().toLowerCase() === SKIP.toLowerCase() || /^\s*(?:langkau|skip)\s*$/i.test(text);
  if (skip) {
    await send(chatId, "OK, terima kasih! / OK, thank you!", MENU_KEYBOARD);
    return true;
  }
  if (step === "review") {
    const stars = starsOf(text);
    if (!stars) return false;
    await q.query(`update reviews set stars = $2, answered_at = now() where order_id = $1 and customer_id = $3`, [orderId, stars, customer.id]);
    await q.query(`update customers set bot_state = $2 where id = $1`, [customer.id, `comment:${orderId}`]);
    await send(chatId, "Terima kasih! Nak tambah komen? Taip di sini, atau tekan Langkau. / Thanks! Add a comment? Type it here, or tap Skip.", SKIP_KEYBOARD);
    return true;
  }
  if (!text.trim()) return false;
  await q.query(`update reviews set comment = $2 where order_id = $1 and customer_id = $3`, [orderId, text.trim().slice(0, 500), customer.id]);
  await send(chatId, "Terima kasih atas komen anda! / Thanks for your comment!", MENU_KEYBOARD);
  return true;
}

export type ReviewRow = { stars: number; comment: string | null; customer: string; at: string };
export type ReviewSummary = { count: number; avg: number | null; recent: ReviewRow[] };

/** Answered reviews of the shop (or one customer): how many, the average, the 5 newest. */
export async function loadReviews(q: Query, shopId: string, customerId: string | null = null): Promise<ReviewSummary> {
  const rows = (await q.query<{ stars: number; comment: string | null; customer: string; at: string | Date }>(`
    select r.stars, r.comment, c.display_name as customer, r.answered_at as at
    from reviews r join customers c on c.id = r.customer_id
    where r.shop_id = $1 and r.stars is not null and ($2::uuid is null or r.customer_id = $2::uuid)
    order by r.answered_at desc`, [shopId, customerId])).rows;
  const avg = rows.length ? Math.round(rows.reduce((s, r) => s + r.stars, 0) / rows.length * 10) / 10 : null;
  return { count: rows.length, avg, recent: rows.slice(0, 5).map((r) => ({ ...r, at: new Date(r.at).toISOString() })) };
}
