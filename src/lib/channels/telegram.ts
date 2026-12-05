// P20 Telegram input adapter (bonus channel). Webhook updates become NormalizedMessages for
// processMessage; approved draft replies go back through the bot. A seller's link t.me/<bot>?start=<shop id>
// ties the chat to that shop (telegram_chats); an unlinked chat falls back to TELEGRAM_SHOP_ID, else the one
// owned telegram_enabled shop (none or several: updates are ignored). Secrets live in env, never in git.
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Db } from "../orders";
import { processMessage } from "../process";
import { approveDraft, type ReplyResult } from "../replies";
import type { NormalizedMessage, ProcessResult } from "../schemas";
import { logActivity } from "../undo";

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
const ASK_NAME = "Hai! Saya KedaiAgent. Siapa nama awak? / Hi! I'm KedaiAgent. What's your name?";
const welcome = (name: string) =>
  `Terima kasih, ${name}! Taip pesanan awak di sini. / Thanks, ${name}! Type your order here.`;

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

/** Send one message to a customer's chat. Only called after the seller approves a draft. */
export async function sendTelegram(chatId: string, text: string): Promise<unknown> {
  const res = await fetch(`https://api.telegram.org/bot${botToken()}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
  });
  if (!res.ok) throw new Error(`Telegram sendMessage failed: ${res.status}`);
  return res.json();
}

/** Download a Telegram photo as a data URL so ILMU can read it without a public bucket. */
export async function photoDataUrl(fileId: string): Promise<string> {
  const token = botToken();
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
  send?: (chatId: string, text: string) => Promise<unknown>;
  process?: (shopId: string, msg: NormalizedMessage, db: Db) => Promise<ProcessResult>;
  downloadPhoto?: (fileId: string) => Promise<string>;
};

export type TelegramOutcome =
  | { kind: "ignored"; reason: string }
  | { kind: "asked_name"; customer_id: string }
  | { kind: "welcomed"; customer_id: string; name: string }
  | { kind: "named"; customer_id: string; name: string }
  | { kind: "message"; customer_id: string; result: ProcessResult };

// Names are echoed back in the welcome and shown in the UI: no control chars or line breaks.
export const cleanName = (s: string) =>
  s.replace(/[\p{Cc}\s]+/gu, " ").trim().slice(0, 80);
const START = /^\/start(?:@\w+)?(?:\s|$)/i;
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
  const send = deps.send ?? sendTelegram;
  const run = deps.process ?? processMessage;

  const customer = (
    await db.query<{ id: string; display_name: string }>(
      `insert into customers (shop_id, display_name, channel, channel_ref) values ($1, '', 'telegram', $2)
       on conflict (shop_id, channel, channel_ref) do update set display_name = customers.display_name
       returning id, display_name`,
      [shopId, chatId],
    )
  ).rows[0];

  const text = m.text ?? "";
  const name = cleanName(customer.display_name);

  if (START.test(text)) {
    if (name) {
      await send(chatId, welcome(name));
      return { kind: "welcomed", customer_id: customer.id, name };
    }
    await send(chatId, ASK_NAME);
    return { kind: "asked_name", customer_id: customer.id };
  }

  if (!name) {
    if (!text.trim() || m.photo?.length) {
      await send(chatId, ASK_NAME);
      return { kind: "asked_name", customer_id: customer.id };
    }
    const entered = cleanName(text);
    await db.query(`update customers set display_name = $2 where id = $1`, [customer.id, entered]);
    await send(chatId, welcome(entered));
    return { kind: "named", customer_id: customer.id, name: entered };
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
  return { kind: "message", customer_id: customer.id, result };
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
    const linked = await db.query(
      `insert into telegram_chats (chat_id, shop_id) select $1, id from shops where id = $2 and owner_user_id is not null
       on conflict (chat_id) do update set shop_id = excluded.shop_id, linked_at = now() returning shop_id`,
      [chatId, code],
    );
    if (linked.rows.length) shopId = code;
  }
  if (!shopId && chatId) {
    shopId = (
      await db.query<{ shop_id: string }>(`select shop_id from telegram_chats where chat_id = $1`, [chatId])
    ).rows[0]?.shop_id;
  }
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
  const fresh = await db.query(
    `insert into telegram_updates (update_id) values ($1) on conflict do nothing returning update_id`,
    [update.update_id],
  );
  if (!fresh.rows.length) return { kind: "ignored", reason: "duplicate update" };
  return handleTelegramUpdate(shopId, update, db, deps);
}

/** Send an already-approved draft reply (direction 'out', status 'draft') through Telegram.
 *  `approved` is the text the seller approved (maybe edited); without it the stored draft is sent. */
export async function sendApprovedReply(
  db: Db,
  shopId: string,
  messageId: string,
  send: (chatId: string, text: string) => Promise<unknown> = sendTelegram,
  approved?: string,
): Promise<{ message_id: string; chat_id: string; text: string }> {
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

    await send(row.chat_id, text);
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
  send: (chatId: string, text: string) => Promise<unknown> = sendTelegram,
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
