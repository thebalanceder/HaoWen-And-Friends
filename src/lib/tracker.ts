// Order tracker: Received → Preparing → Ready → Collected (or Cancelled). Live orders keep orders.status
// (open / over_capacity: holds stock, capacity) and move through orders.stage; Collected and Cancelled ARE
// orders.status done / cancelled, so the stock and undo rules of orderActions.ts stay the one source.
import { sendEmail } from "./channels/email";
import { shopSender } from "./channels/telegram";
import { markDone } from "./orderActions";
import { askReview } from "./reviews";
import type { Db, Query } from "./orders";
import { nextTrack, trackOf, type Stage, type Track } from "./track";
import { noticeChannel } from "./track";
import { logActivity, orderSnapshot } from "./undo";

export * from "./track";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

/** One tap: move a live order of this shop to its next step. Ready → Collected goes through markDone (stock, undo log). */
export async function advanceOrder(db: Db, shopId: string, orderId: string): Promise<Track> {
  if (!UUID.test(orderId)) throw new Error("order not found or not open");
  const o = (await db.query<{ status: string; stage: Stage }>(
    `select status, stage from orders where id = $1 and shop_id = $2 and status in ('open', 'over_capacity')`,
    [orderId, shopId])).rows[0];
  if (!o) throw new Error("order not found or not open");
  const next = nextTrack(o.stage)!;
  if (next === "collected") {
    await markDone(db, shopId, orderId);
    return next;
  }
  await db.transaction(async (tx) => {
    const before = await orderSnapshot(tx, orderId);
    // `stage = $3`: a second tap on a stale card doesn't skip a step
    const r = await tx.query(`update orders set stage = $4 where id = $1 and shop_id = $2 and stage = $3
      and status in ('open', 'over_capacity') returning 1`, [orderId, shopId, o.stage, next]);
    if (!r.rows.length) throw new Error("order changed meanwhile");
    // logged so the card's Undo can step back (#207)
    await logActivity(tx, { shopId, actor: "seller", kind: "order_stage", entity: "orders", entityId: orderId,
      before, after: await orderSnapshot(tx, orderId) });
  });
  return next;
}

export type NoticeResult = { ok: true; via: "telegram" | "email" } | { ok: false; error: "email_off" | "refused" | "failed" };
export type NoticeDeps = {
  /** The shop's Telegram sender: its own bot when connected, else the shared bot. */
  telegram: (db: Db, shopId: string) => Promise<(chatId: string, text: string, extra?: { reply_markup?: unknown }) => Promise<unknown>>;
  email: (to: string, subject: string, text: string) => Promise<unknown>;
  emailReady: () => boolean;
};
export const emailReady = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
const realDeps: NoticeDeps = { telegram: shopSender, email: sendEmail, emailReady };

/** Send the seller-approved notice through the bot (Telegram) or by email (form orders). Called only from the seller's tap.
 *  WhatsApp and channel-less customers are refused: the seller sends those from their phone. */
export async function sendNotice(q: Db, shopId: string, orderId: string, text: string, deps: NoticeDeps = realDeps): Promise<NoticeResult> {
  const body = text.trim();
  if (!UUID.test(orderId) || !body || body.length > 2000) return { ok: false, error: "refused" };
  const c = (await q.query<{ channel: string; channel_ref: string | null; email: string | null; shop: string; status: string }>(`
    select c.channel, c.channel_ref, c.email, s.name as shop, o.status
    from orders o join customers c on c.id = o.customer_id join shops s on s.id = o.shop_id
    where o.id = $1 and o.shop_id = $2`, [orderId, shopId])).rows[0];
  if (!c) return { ok: false, error: "refused" };
  const via = noticeChannel(c);
  try {
    if (via === "telegram" && c.channel_ref) {
      const send = await deps.telegram(q, shopId);
      await send(c.channel_ref, body);
      // the Collected notice went out on the seller's tap: ask for a review once (never for that order again)
      if (c.status === "done") await askReview(q, shopId, orderId, c.channel_ref, send).catch((e) => console.error("tracker: review ask failed", e));
      return { ok: true, via };
    }
    if (via === "email" && c.email) {
      if (!deps.emailReady()) return { ok: false, error: "email_off" };
      await deps.email(c.email, `${c.shop}: order update`, body);
      return { ok: true, via };
    }
  } catch (e) {
    console.error("tracker: notice failed", e);
    return { ok: false, error: "failed" };
  }
  return { ok: false, error: "refused" };
}

/** CSV rows' emails onto their form customers (customer = sender, as saveIncoming keys them). Bad addresses are skipped. */
export async function saveFormEmails(q: Query, shopId: string, rows: { sender?: string; email?: string }[]): Promise<void> {
  for (const r of rows)
    if (r.sender && r.email && EMAIL.test(r.email))
      await q.query(`update customers set email = $3 where shop_id = $1 and channel = 'form' and channel_ref = $2`,
        [shopId, r.sender, r.email]);
}

/** What the public /track/<token> page may show: shop name and the shop's own Telegram bot (its public @username),
 *  and per order its items, pickup time, status, total and pay state. Nothing about anyone else (no names, phones or ids). */
export type TrackOrder = {
  pickupAt: string | null; track: Track; lines: { item: string; qty: number; unit: string }[];
  total: number; pay: "unpaid" | "paid" | "check";
};
export type TrackView = { shop: string; bot: string | null; orders: TrackOrder[] };
const RECENT_DAYS = 14; // a customer link lists live orders and ones created in the last two weeks

/** `token`: an order's track_token (that one order) or a customer's (their recent orders at that shop, newest pickup last). */
export async function loadTrack(q: Query, token: string): Promise<TrackView | null> {
  if (!UUID.test(token)) return null;
  const { rows } = await q.query<{
    id: string; shop: string; bot: string | null; pickup_at: string | Date | null; status: string; stage: Stage; pay_status: TrackOrder["pay"];
    item: string | null; qty: number | null; unit: string | null; unit_price: string | null;
  }>(`
    select o.id, s.name as shop, b.bot_username as bot, o.pickup_at, o.status, o.stage, o.pay_status, i.name as item, l.qty, i.unit, l.unit_price
    from orders o join shops s on s.id = o.shop_id join customers c on c.id = o.customer_id
    left join shop_bots b on b.shop_id = o.shop_id
    left join order_lines l on l.order_id = o.id left join items i on i.id = l.item_id
    where o.track_token = $1
       or (c.track_token = $1 and (o.status in ('open', 'over_capacity') or o.created_at > now() - make_interval(days => $2)))
    order by o.pickup_at nulls last, o.created_at, o.id, i.name`, [token, RECENT_DAYS]);
  if (!rows.length) return null;
  const orders = new Map<string, TrackOrder>();
  for (const r of rows) {
    let o = orders.get(r.id);
    if (!o) orders.set(r.id, (o = {
      pickupAt: r.pickup_at ? new Date(r.pickup_at).toISOString() : null, track: trackOf(r.status, r.stage), lines: [], total: 0, pay: r.pay_status,
    }));
    if (r.item && r.qty) {
      o.lines.push({ item: r.item, qty: r.qty, unit: r.unit ?? "" });
      o.total += r.qty * Number(r.unit_price); // the order's own prices (copied at order time), as the drafts quote them
    }
  }
  return { shop: rows[0].shop, bot: rows[0].bot, orders: [...orders.values()] };
}
