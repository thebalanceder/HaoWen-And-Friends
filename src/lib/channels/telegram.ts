// P20 Telegram input adapter (bonus channel). Webhook updates become NormalizedMessages for
// processMessage; approved draft replies go back through the bot. A seller's link t.me/<bot>?start=<shop id>
// ties the chat to that shop (telegram_chats); an unlinked chat falls back to TELEGRAM_SHOP_ID, else the one
// owned telegram_enabled shop (none or several: updates are ignored). Secrets live in env, never in git.
// A shop can also connect its own bot (shopBot.ts): its webhook route sends every chat to that shop and
// replies through that shop's token. Bot texts are the seller's (shops.bot_texts) with built-in defaults.
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Db } from "../orders";
import { cancelOrder } from "../orderActions";
import { draftSlipReply, matchPayment, readSlip, slipHash, type PaymentResult, type SlipRead } from "../payments";
import { processMessage } from "../process";
import { reviewReply } from "../reviews";
import { approveDraft, pickupText, type ReplyResult } from "../replies";
import type { NormalizedMessage, ProcessResult } from "../schemas";
import { trackUrl } from "../track";
import { logActivity } from "../undo";
import { fillText, shopBot, shopTexts } from "./shopBot";

const TelegramChat = z.object({ id: z.number() });

export const TelegramUpdate = z.object({
  update_id: z.number(),
  message: z
    .object({
      message_id: z.number(),
      chat: TelegramChat,
      from: z.object({ id: z.number(), first_name: z.string().optional(), username: z.string().optional() }).optional(),
      date: z.number(),
      text: z.string().optional(),
      photo: z.array(z.object({ file_id: z.string(), width: z.number(), height: z.number() })).optional(),
    })
    .optional(),
});
export type TelegramUpdate = z.infer<typeof TelegramUpdate>;

/** Empty display_name means we have asked for the customer's name and are waiting for it. */
export const AWAITING_NAME = "";

/** Constant-time check of Telegram's `X-Telegram-Bot-Api-Secret-Token` header. */
export function hasSecret(got: string | null, want: string | undefined): boolean {
  if (!got || !want) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

const botToken = () => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  return token;
};

/** Extra sendMessage fields, e.g. a reply keyboard. */
export type SendExtra = { reply_markup?: unknown };
/** The bot's "Menu" button under the chat box: tapping it sends the text "Menu". */
export const MENU_KEYBOARD: SendExtra = { reply_markup: { keyboard: [[{ text: "Menu" }]], resize_keyboard: true, is_persistent: true } };

/** Under the order-received reply: Menu, and a Cancel order button (it sends "Batal pesanan / Cancel order"). */
export const CANCEL_BUTTON = "Batal pesanan / Cancel order";
export const ORDER_KEYBOARD: SendExtra = {
  reply_markup: { keyboard: [[{ text: "Menu" }, { text: CANCEL_BUTTON }]], resize_keyboard: true, is_persistent: true },
};
const YES = "Ya / Yes";
const NO = "Tidak / No";
const YES_NO: SendExtra = { reply_markup: { keyboard: [[{ text: YES }, { text: NO }]], resize_keyboard: true, one_time_keyboard: true } };

/** Send one message to a chat, through `token` (a shop's own bot) or else the shared bot. */
export async function sendTelegram(chatId: string, text: string, token: string = botToken(), extra: SendExtra = {}): Promise<unknown> {
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, ...extra }),
  });
  if (!res.ok) throw new Error(`Telegram sendMessage failed: ${res.status}`);
  return res.json();
}

/** Send a menu photo from the private bucket: Telegram fetches it through a short-lived signed link. */
export async function sendTelegramPhoto(chatId: string, path: string, caption: string, token: string = botToken()): Promise<unknown> {
  const { LINK_SECONDS, photoStore } = await import("../itemPhotos");
  const url = (await (await photoStore()).createSignedUrl(path, LINK_SECONDS)).data?.signedUrl;
  if (!url) throw new Error("No signed link for the menu photo");
  const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, photo: url, caption }),
  });
  if (!res.ok) throw new Error(`Telegram sendPhoto failed: ${res.status}`);
  return res.json();
}

/** The sender for a shop's customers, for order updates and approvals: back through the bot the customer last wrote
 *  to (customers.telegram_bot); the shop's own bot when connected and the customer has not used the shared one. */
export async function shopSender(db: Db, shopId: string): Promise<(chatId: string, text: string, extra?: SendExtra) => Promise<unknown>> {
  const token = (await shopBot(db, shopId))?.bot_token;
  // read up front: callers send inside a transaction, and a query on `db` there would wait on it
  // shortcut: all of the shop's shared-bot chats in one set; fine for home-shop sizes, filter by chat if a shop gets thousands
  const shared = new Set((await db.query<{ chat: string }>(
    `select channel_ref as chat from customers where shop_id = $1 and channel = 'telegram' and telegram_bot = 'shared'`, [shopId])).rows.map((r) => r.chat));
  return (chatId, text, extra) => sendTelegram(chatId, text, shared.has(chatId) ? undefined : token, extra);
}

/** Send `text` to a shop's Telegram customer through the right bot. */
export async function sendToShopChat(db: Db, shopId: string, chatId: string, text: string): Promise<unknown> {
  return (await shopSender(db, shopId))(chatId, text);
}

/** Download a Telegram photo as a data URL so ILMU can read it without a public bucket. */
export async function photoDataUrl(fileId: string, token: string = botToken()): Promise<string> {
  const meta = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`).then(
    (r) => r.json() as Promise<{ result?: { file_path?: string } }>,
  );
  const path = meta.result?.file_path;
  if (!path) throw new Error("Telegram getFile failed");
  const res = await fetch(`https://api.telegram.org/file/bot${token}/${path}`);
  if (!res.ok) throw new Error(`Telegram photo download failed: ${res.status}`);
  const type = res.headers.get("content-type") ?? "image/jpeg";
  return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
}

export type TelegramDeps = {
  send?: (chatId: string, text: string, extra?: SendExtra) => Promise<unknown>;
  process?: (shopId: string, msg: NormalizedMessage, db: Db) => Promise<ProcessResult>;
  downloadPhoto?: (fileId: string) => Promise<string>;
  /** Send one menu photo (a Storage path) with its caption. */
  sendPhoto?: (chatId: string, path: string, caption: string) => Promise<unknown>;
  readSlip?: (image: string) => Promise<SlipRead>;
  /** Which bot the update came through; recorded on the customer so replies go back the same way. */
  bot?: "shared" | "own";
};

export type TelegramOutcome =
  | { kind: "ignored"; reason: string }
  | { kind: "asked_name"; customer_id: string }
  | { kind: "welcomed"; customer_id: string; name: string }
  | { kind: "named"; customer_id: string; name: string }
  | { kind: "menu"; customer_id: string }
  | { kind: "review"; customer_id: string }
  | { kind: "cancel"; customer_id: string; step: "asked" | "cancelled" | "kept" | "requested" | "none" }
  | { kind: "shop_info"; shop_id: string }
  | { kind: "message"; customer_id: string; result: ProcessResult; acknowledged: boolean; slip?: PaymentResult };

// Names are echoed back in the welcome and shown in the UI: no control chars or line breaks.
export const cleanName = (s: string) =>
  s.replace(/[\p{Cc}\s]+/gu, " ").trim().slice(0, 80);
const START = /^\/start(?:@\w+)?(?:\s|$)/i;
const BARE = /^\/(?:start|shop)(?:@\w+)?\s*$/i;
const MENU = /^\/?(?:menu|harga|price|prices|senarai harga)(?:@\w+)?\s*\??\s*$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The shop id in `/start <shop id>`, sent when a customer opens the seller's t.me link; else null. */
export function startCode(text: string | undefined): string | null {
  const code = text?.match(/^\/start(?:@\w+)?\s+(\S+)/i)?.[1];
  return code && UUID.test(code) ? code.toLowerCase() : null;
}

/** The shared bot's @username from getMe, or null when no token is set or Telegram does not answer. */
export async function botUsername(): Promise<string | null> {
  if (!process.env.TELEGRAM_BOT_TOKEN) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken()}/getMe`, { next: { revalidate: 3600 } });
    const json = (await res.json()) as { result?: { username?: string } };
    return json.result?.username ?? null;
  } catch {
    return null;
  }
}

export async function handleTelegramUpdate(
  shopId: string,
  update: TelegramUpdate,
  db: Db,
  deps: TelegramDeps = {},
): Promise<TelegramOutcome> {
  const m = update.message;
  if (!m) return { kind: "ignored", reason: "no message" };
  const chatId = String(m.chat.id);
  const send = deps.send ?? ((c: string, x: string, e?: SendExtra) => sendTelegram(c, x, undefined, e));
  const run = deps.process ?? processMessage;

  const customer = (
    await db.query<{ id: string; display_name: string; bot_state: string | null }>(
      `insert into customers (shop_id, display_name, channel, channel_ref, telegram_bot) values ($1, '', 'telegram', $2, $3)
       on conflict (shop_id, channel, channel_ref) do update set telegram_bot = coalesce($3, customers.telegram_bot)
       returning id, display_name, bot_state`,
      [shopId, chatId, deps.bot ?? null],
    )
  ).rows[0];

  const text = m.text ?? "";
  const name = cleanName(customer.display_name);
  const t = await shopTexts(db, shopId);
  const fill = (tpl: string, vars: Record<string, string> = {}) => fillText(tpl, { shop: t.shop, name, ...vars });
  const welcomeWithMenu = async (who: string) => {
    const menu = await menuText(db, shopId, fill(t.menu_header, { name: who }));
    return [fill(t.welcome, { name: who }), menu].filter(Boolean).join("\n\n");
  };

  if (START.test(text)) {
    if (name) {
      await send(chatId, await welcomeWithMenu(name), MENU_KEYBOARD);
      return { kind: "welcomed", customer_id: customer.id, name };
    }
    await send(chatId, fill(t.ask_name));
    return { kind: "asked_name", customer_id: customer.id };
  }

  if (!name) {
    if (!text.trim() || m.photo?.length) {
      await send(chatId, fill(t.ask_name));
      return { kind: "asked_name", customer_id: customer.id };
    }
    const entered = cleanName(text);
    await db.query(`update customers set display_name = $2 where id = $1`, [customer.id, entered]);
    await send(chatId, await welcomeWithMenu(entered), MENU_KEYBOARD);
    return { kind: "named", customer_id: customer.id, name: entered };
  }

  if (!m.photo?.length && await reviewReply(db, customer, text, chatId, send)) return { kind: "review", customer_id: customer.id };
  const cancel = await botCancel(db, shopId, customer, text, m.photo?.length ? null : new Date(m.date * 1000).toISOString(), chatId, send);
  if (cancel) return cancel;

  if (MENU.test(text.trim()) && !m.photo?.length) {
    const sendPhoto = deps.sendPhoto ?? ((c: string, p: string, cap: string) => sendTelegramPhoto(c, p, cap));
    // photos first, then the text menu; a photo that fails must not cost the customer the menu
    for (const p of await menuPhotos(db, shopId))
      await sendPhoto(chatId, p.path, p.caption).catch((e) => console.error("menu photo:", e));
    await send(chatId, (await menuText(db, shopId, fill(t.menu_header))) || fill(t.menu_header), MENU_KEYBOARD);
    return { kind: "menu", customer_id: customer.id };
  }

  const sent_at = new Date(m.date * 1000).toISOString();
  const photo = m.photo?.[m.photo.length - 1];
  let msg: NormalizedMessage;
  if (photo) {
    const image = await (deps.downloadPhoto ?? photoDataUrl)(photo.file_id);
    msg = { sender: chatId, text: text || undefined, image, sent_at, channel: "telegram" };
  } else if (text.trim()) {
    msg = { sender: chatId, text, sent_at, channel: "telegram" };
  } else {
    return { kind: "ignored", reason: "no text or photo" };
  }

  const result = await run(shopId, msg, db);
  // Automatic acknowledgement of a new order only; the seller's confirmation draft still waits for Approve.
  let acknowledged = false;
  const order = result.order_id && result.message_id ? await newOrderSummary(db, result.order_id, result.message_id) : null;
  if (order) {
    try {
      await send(chatId, fill(t.order_received, order), ORDER_KEYBOARD);
      acknowledged = true;
    } catch (e) {
      console.error("telegram: order acknowledgement not sent", e);
    }
  }
  // a payment slip photo: matched in code like an in-app upload; the result waits as a draft for the seller's tap
  let slip: PaymentResult | undefined;
  if (msg.image && result.ai?.label === "payment") {
    try {
      const read = await (deps.readSlip ?? readSlip)(msg.image);
      if (read.clear && read.amount !== null) {
        const match = await matchPayment(db, {
          shopId, customerId: customer.id, messageId: result.message_id, amount: read.amount,
          reference: read.reference, paidOn: read.paid_on, imageHash: slipHash(msg.image),
        });
        await draftSlipReply(db, shopId, customer.id, match, result.message_id);
        slip = match.result;
      }
    } catch (e) {
      console.error("telegram: slip not matched", e); // the message stays in the inbox for the seller
    }
  }
  return { kind: "message", customer_id: customer.id, result, acknowledged, ...(slip ? { slip } : {}) };
}

const rm = (n: number) => `RM${n.toFixed(2)}`;

const CANCEL = /^\s*\/?(?:cancel|batal|batalkan)(?:@\w+)?(?:\s+(?:order|pesanan|tempahan))?\s*$/i;
// the whole message must be the answer: "ok nak 2 karipap" is a new order, not a yes
const SAYS_YES = /^\s*(?:ya|yes|y|ok|okay|boleh|betul|ya \/ yes)[.!\s]*$/i;
const SAYS_NO = /^\s*(?:tidak|tak|no|n|jangan|tidak \/ no)[.!\s]*$/i;

/** Cancel through the bot (Tee, run 7). "cancel" / the Cancel order button on the customer's latest live order:
 *  still Received -> "Cancel 2 × Karipap (RM16.00)? Yes / No", and Yes cancels it (stock and capacity freed, logged);
 *  already Preparing or Ready -> a cancel request in Needs a look that the seller accepts (Accept cancel) or answers.
 *  Fixed texts from the DB, no AI words (nothing AI-written is sent without the seller). Null: not a cancel message. */
async function botCancel(
  db: Db, shopId: string, customer: { id: string; bot_state: string | null }, text: string, sentAt: string | null,
  chatId: string, send: NonNullable<TelegramDeps["send"]>,
): Promise<TelegramOutcome | null> {
  const out = (step: Extract<TelegramOutcome, { kind: "cancel" }>["step"]): TelegramOutcome => ({ kind: "cancel", customer_id: customer.id, step });
  const pending = customer.bot_state?.match(/^cancel:(.+)$/)?.[1];
  if (customer.bot_state) await db.query(`update customers set bot_state = null where id = $1`, [customer.id]);
  if (pending && sentAt && (SAYS_YES.test(text) || SAYS_NO.test(text))) {
    const order = await liveOrder(db, shopId, customer.id, pending);
    if (!SAYS_YES.test(text) || !order) {
      await send(chatId, order ? "OK, pesanan kekal. / OK, your order stays." : NO_LIVE, MENU_KEYBOARD);
      return out("kept");
    }
    if (order.stage !== "received") return request(order);
    await cancelOrder(db, shopId, order.id);
    // the confirmation draft waiting for the seller is about an order that is gone
    await db.query(`update messages set status = 'discarded' where reply_to = $1 and direction = 'out' and status = 'draft'`, [order.source]);
    await send(chatId, `Pesanan dibatalkan / Order cancelled: ${order.summary}.`, MENU_KEYBOARD);
    return out("cancelled");
  }
  if (!sentAt || !(CANCEL.test(text) || text.trim().toLowerCase() === CANCEL_BUTTON.toLowerCase())) return null;
  const order = await liveOrder(db, shopId, customer.id);
  if (!order) {
    await send(chatId, NO_LIVE, MENU_KEYBOARD);
    return out("none");
  }
  if (order.stage !== "received") return request(order);
  await db.query(`update customers set bot_state = $2 where id = $1`, [customer.id, `cancel:${order.id}`]);
  await send(chatId, `Batalkan ${order.summary}? / Cancel ${order.summary}?`, YES_NO);
  return out("asked");

  async function request(o: LiveOrder): Promise<TelegramOutcome> {
    // a cancel message in Needs a look; the seller's Accept cancel re-runs it on this order (resolveChange)
    const ai = { label: "cancel", lines: [], pickup: null, payment_method: null, change: null, confidence: 1, draft: "" };
    await db.query(`
      insert into messages (shop_id, customer_id, direction, channel, text, sent_at, status, label, ai_json)
      values ($1, $2, 'in', 'telegram', $3, $4, 'needs_review', 'cancel', $5::text::jsonb)`,
    [shopId, customer.id, text, sentAt, JSON.stringify({ reason: "cancel_request", candidate_order_ids: [o.id], ai })]);
    await send(chatId, `Pesanan ${o.summary} sedang disediakan, jadi penjual perlu setuju dulu. Kami dah hantar permintaan batal. / ` +
      `Your order ${o.summary} is already being prepared, so the seller has to agree. We sent them your cancel request.`, MENU_KEYBOARD);
    return out("requested");
  }
}

const NO_LIVE = "Tiada pesanan aktif untuk dibatalkan. / You have no open order to cancel.";
type LiveOrder = { id: string; stage: string; source: string | null; summary: string };

/** The customer's latest live order (or `id`, if still live) as "2 × Karipap (RM16.00)", order prices. */
async function liveOrder(db: Db, shopId: string, customerId: string, id?: string): Promise<LiveOrder | null> {
  const rows = (await db.query<{ id: string; stage: string; source: string | null; name: string; qty: number; price: string }>(`
    select o.id, o.stage, o.source_message_id as source, i.name, l.qty, l.unit_price as price
    from orders o join order_lines l on l.order_id = o.id join items i on i.id = l.item_id
    where o.id = (select id from orders where shop_id = $1 and customer_id = $2 and status in ('open', 'over_capacity')
                  and ($3::uuid is null or id = $3::uuid) order by created_at desc limit 1)
    order by i.name`, [shopId, customerId, id ?? null])).rows;
  if (!rows.length) return null;
  const total = rows.reduce((s, r) => s + r.qty * Number(r.price), 0);
  return { id: rows[0].id, stage: rows[0].stage, source: rows[0].source,
    summary: `${rows.map((r) => `${r.qty} × ${r.name}`).join(", ")} (${rm(total)})` };
}

/** How to order from the menu, under the item lines. */
export const MENU_HOWTO = "Taip pesanan, cth: 2 {item} esok 10 pagi / Type your order, e.g. 2 {item} tomorrow 10am";

/** The header, one "Karipap: RM8.00 / box" line per item a customer can order now (active, and in stock when
 *  stock is tracked), then how to order. Prices are the DB's. */
export async function menuText(db: Db, shopId: string, header: string): Promise<string> {
  const items = (
    await db.query<{ name: string; price: string; unit: string }>(
      `select name, price, unit from items
       where shop_id = $1 and active and (stock_qty is null or stock_qty > 0) order by name`,
      [shopId],
    )
  ).rows;
  if (!items.length) return "";
  const lines = items.map((i) => `• ${i.name}: ${rm(Number(i.price))} / ${i.unit}`).join("\n");
  // a header with {items} (sellers typed it in run 7) gets the lines there; otherwise they go under it
  const head = header.includes("{items}") ? header.replaceAll("{items}", lines) : `${header}\n${lines}`;
  return [head, "", MENU_HOWTO.replaceAll("{item}", items[0].name)].join("\n");
}

/** The menu items that have a photo (same filter and DB prices as menuText), captioned "Karipap: RM8.00 / box". */
export async function menuPhotos(db: Db, shopId: string): Promise<{ path: string; caption: string }[]> {
  return (
    await db.query<{ name: string; price: string; unit: string; photo_path: string }>(
      `select name, price, unit, photo_path from items
       where shop_id = $1 and active and (stock_qty is null or stock_qty > 0) and photo_path is not null order by name`,
      [shopId],
    )
  ).rows.map((i) => ({ path: i.photo_path, caption: `${i.name}: ${rm(Number(i.price))} / ${i.unit}` }));
}

/** {items}, {total}, {pickup}, {track} of the order this message created; null when it only changed an older order. */
export async function newOrderSummary(
  db: Db,
  orderId: string,
  messageId: string,
): Promise<{ items: string; total: string; pickup: string; track: string } | null> {
  const lines = (
    await db.query<{ name: string; qty: number; unit_price: string; pickup_at: string | null; language: string; token: string }>(
      `select i.name, ol.qty, ol.unit_price, o.pickup_at::text as pickup_at, s.language, o.track_token::text as token
       from orders o join order_lines ol on ol.order_id = o.id join items i on i.id = ol.item_id
       join shops s on s.id = o.shop_id
       where o.id = $1 and o.source_message_id = $2 order by i.name`,
      [orderId, messageId],
    )
  ).rows;
  if (!lines.length) return null;
  const total = lines.reduce((s, l) => s + l.qty * Number(l.unit_price), 0);
  return {
    items: lines.map((l) => `• ${l.qty} x ${l.name} — ${rm(l.qty * Number(l.unit_price))}`).join("\n"),
    total: rm(total),
    pickup: lines[0].pickup_at ? pickupText(lines[0].pickup_at, lines[0].language === "en" ? "en" : "ms") : "-", // same format as the drafts
    track: trackUrl(lines[0].token),
  };
}

/** Webhook entry: resolve the shop (seller link, then env/single-shop fallback), skip a redelivered update_id, then handle the update once. */
export async function receiveTelegramUpdate(
  db: Db,
  update: TelegramUpdate,
  envShopId: string | undefined,
  deps: TelegramDeps = {},
): Promise<TelegramOutcome> {
  const chatId = update.message ? String(update.message.chat.id) : null;
  let shopId: string | undefined;
  const code = startCode(update.message?.text);
  if (chatId && code) {
    // Only an owned shop can be linked; a stale or forged code falls through to the chat's old link.
    const link = await db.query(
      `insert into telegram_chats (chat_id, shop_id) select $1, id from shops where id = $2 and owner_user_id is not null
       on conflict (chat_id) do update set shop_id = excluded.shop_id, linked_at = now() returning shop_id`,
      [chatId, code],
    );
    if (link.rows.length) shopId = code;
  }
  let linked = Boolean(shopId);
  if (!shopId && chatId) {
    shopId = (
      await db.query<{ shop_id: string }>(`select shop_id from telegram_chats where chat_id = $1`, [chatId])
    ).rows[0]?.shop_id;
  }
  linked ||= Boolean(shopId);
  shopId ??= envShopId;
  if (!shopId) {
    const shops = (
      await db.query<{ id: string }>(`select id from shops where telegram_enabled and owner_user_id is not null limit 2`)
    ).rows;
    if (shops.length !== 1) {
      console.error(`telegram webhook: chat not linked and ${shops.length ? "several" : "no"} telegram_enabled shops; set TELEGRAM_SHOP_ID`);
      return { kind: "ignored", reason: "no telegram shop" };
    }
    shopId = shops[0].id;
  }
  if (!(await firstDelivery(db, "", update.update_id))) return { kind: "ignored", reason: "duplicate update" };

  // Live test bug: a chat that already used the shared bot gets a bare /start (no shop code) and silently
  // stays on its first shop. Say which shop it is on and how to switch.
  const text = update.message?.text ?? "";
  const isShop = /^\/shop/i.test(text);
  if (chatId && BARE.test(text) && (linked || isShop)) {
    const shop = (await db.query<{ name: string }>(`select name from shops where id = $1`, [shopId])).rows[0];
    await (deps.send ?? sendTelegram)(chatId, shopInfo(shop?.name ?? "", shopId));
    if (isShop) return { kind: "shop_info", shop_id: shopId };
  }
  return handleTelegramUpdate(shopId, update, db, { bot: "shared", ...deps });
}

export const shopInfo = (shop: string, shopId: string) =>
  `Chat ini disambung ke kedai ${shop} (ID: ${shopId}). Untuk tukar kedai, buka semula pautan daripada penjual, atau taip /start <ID kedai>.\n` +
  `This chat is linked to ${shop} (ID: ${shopId}). To switch shops, open the seller's link again, or type /start <shop ID>.`;

/** Replay guard: true the first time this bot's update_id is seen. */
async function firstDelivery(db: Db, bot: string, updateId: number): Promise<boolean> {
  const fresh = await db.query(
    `insert into telegram_updates (bot, update_id) values ($1, $2) on conflict do nothing returning update_id`,
    [bot, updateId],
  );
  return fresh.rows.length > 0;
}

/** Webhook entry for a shop's own bot: every chat belongs to this shop, and replies go through its token. */
export async function receiveShopBotUpdate(
  db: Db,
  shopId: string,
  token: string,
  update: TelegramUpdate,
  deps: TelegramDeps = {},
): Promise<TelegramOutcome> {
  if (!(await firstDelivery(db, shopId, update.update_id))) return { kind: "ignored", reason: "duplicate update" };
  return handleTelegramUpdate(shopId, update, db, {
    send: (chatId, text, extra) => sendTelegram(chatId, text, token, extra),
    downloadPhoto: (fileId) => photoDataUrl(fileId, token),
    sendPhoto: (chatId, path, caption) => sendTelegramPhoto(chatId, path, caption, token),
    bot: "own",
    ...deps,
  });
}

/** Send an already-approved draft reply (direction 'out', status 'draft') through Telegram.
 *  `approved` is the text the seller approved (maybe edited); without it the stored draft is sent. */
export async function sendApprovedReply(
  db: Db,
  shopId: string,
  messageId: string,
  send?: (chatId: string, text: string) => Promise<unknown>,
  approved?: string,
): Promise<{ message_id: string; chat_id: string; text: string }> {
  const deliver = send ?? (await shopSender(db, shopId));
  return db.transaction(async (tx) => {
    const row = (
      await tx.query<{
        id: string;
        text: string | null;
        status: string;
        direction: string;
        channel: string;
        chat_id: string | null;
      }>(
        `select m.id, m.text, m.status, m.direction, c.channel, c.channel_ref as chat_id
         from messages m join customers c on c.id = m.customer_id
         where m.id = $1 and m.shop_id = $2 for update`,
        [messageId, shopId],
      )
    ).rows[0];
    if (!row) throw new Error("message not found");
    if (row.direction !== "out" || row.status !== "draft") throw new Error("only a draft reply can be approved");
    if (row.channel !== "telegram") throw new Error("customer is not on Telegram");
    if (!row.chat_id) throw new Error("customer has no Telegram chat id");
    const text = approved?.trim() || row.text;
    if (!text) throw new Error("draft has no text");

    await deliver(row.chat_id, text);
    await tx.query(`update messages set status = 'sent', text = $2, sent_at = now() where id = $1`, [messageId, text]);
    await logActivity(tx, {
      shopId,
      actor: "seller",
      kind: "reply_sent",
      entity: "messages",
      entityId: messageId,
      before: { status: "draft", text: row.text },
      after: { status: "sent", text },
    });
    return { message_id: messageId, chat_id: row.chat_id, text };
  });
}

/** The seller tapped Approve. A Telegram customer gets the reply through the bot, and it is marked sent
 *  only once Telegram took it; anyone else gets it from the seller's phone, so it is only recorded. */
export async function approveReply(
  db: Db,
  shopId: string,
  draftId: string,
  text: string,
  send?: (chatId: string, text: string) => Promise<unknown>,
): Promise<ReplyResult | { ok: false; error: "send_failed" }> {
  const body = text.trim();
  if (!body) return { ok: false, error: "empty" };
  const draft = (
    await db.query<{ channel: string }>(
      `select c.channel from messages m join customers c on c.id = m.customer_id
       where m.id = $1 and m.shop_id = $2 and m.direction = 'out' and m.status = 'draft'`,
      [draftId, shopId],
    )
  ).rows[0];
  if (!draft) return { ok: false, error: "gone" };
  if (draft.channel !== "telegram") return approveDraft(db, shopId, draftId, body);
  try {
    await sendApprovedReply(db, shopId, draftId, send, body);
    return { ok: true };
  } catch (e) {
    console.error("telegram: approved reply not sent", e);
    return { ok: false, error: "send_failed" };
  }
}
