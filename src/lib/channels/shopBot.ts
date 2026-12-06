// A shop's own Telegram bot: the seller pastes a BotFather token in Shop settings, we check it with getMe,
// point its webhook at /api/telegram/webhook/<shop id> with a fresh secret, and keep the token server-side
// (shop_bots, no RLS policies). Also the seller-editable bot texts, with {placeholders}.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { Db } from "../orders";
import { findBotToken } from "./botToken";

export const BOT_TEXT_KEYS = ["ask_name", "welcome", "menu_header", "order_received"] as const;
export type BotTextKey = (typeof BOT_TEXT_KEYS)[number];
export type BotTexts = Record<BotTextKey, string>;

export const DEFAULT_BOT_TEXTS: BotTexts = {
  ask_name: "Hai! Saya KedaiAgent. Siapa nama awak? / Hi! I'm KedaiAgent. What's your name?",
  welcome: "Terima kasih, {name}! Taip pesanan awak di sini. / Thanks, {name}! Type your order here.",
  menu_header: "Menu {shop}:",
  order_received:
    // not a confirmation: the seller's approved draft is the one confirmation the customer gets (user test U9)
    "Terima kasih {name}! Kami dah terima mesej pesanan awak / We got your order message:\n{items}\nJumlah / Total: {total}\nAmbil / Pickup: {pickup}\n" +
    "Belum disahkan: penjual akan sahkan sekejap lagi. / Not confirmed yet: the seller will confirm shortly.",
};

/** What a seller may save: known keys only, short texts. An empty text means "use the default". */
export const BotTextsInput = z.object({
  ask_name: z.string().max(1000).optional(),
  welcome: z.string().max(1000).optional(),
  menu_header: z.string().max(1000).optional(),
  order_received: z.string().max(1000).optional(),
});

/** Fill {name}, {shop}, {total}, {items}, {pickup}; an unknown {word} is left as typed. */
export function fillText(template: string, vars: Partial<Record<string, string>>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}

/** The shop's texts with defaults for anything the seller left empty, plus the shop name. */
export async function shopTexts(db: Db, shopId: string): Promise<BotTexts & { shop: string; saved: Partial<BotTexts> }> {
  const row = (
    await db.query<{ name: string; bot_texts: Partial<BotTexts> | string | null }>(
      `select name, bot_texts from shops where id = $1`,
      [shopId],
    )
  ).rows[0];
  // rows saved before run 7 hold a JSON string, not an object (N4): read both
  const raw = row?.bot_texts;
  const saved: Partial<BotTexts> = (typeof raw === "string" ? JSON.parse(raw) : raw) ?? {};
  const texts = Object.fromEntries(
    BOT_TEXT_KEYS.map((k) => [k, saved[k]?.trim() ? saved[k] : DEFAULT_BOT_TEXTS[k]]),
  ) as BotTexts;
  return { ...texts, shop: row?.name ?? "", saved };
}

export async function saveShopTexts(db: Db, shopId: string, texts: Partial<BotTexts>): Promise<void> {
  const clean = Object.fromEntries(BOT_TEXT_KEYS.filter((k) => texts[k]?.trim()).map((k) => [k, texts[k]!.trim()]));
  await db.query(`update shops set bot_texts = $2::text::jsonb where id = $1`, [shopId, JSON.stringify(clean)]);
}

export type ShopBot = { shop_id: string; bot_token: string; bot_username: string; bot_name: string; webhook_secret: string };

export async function shopBot(db: Db, shopId: string): Promise<ShopBot | null> {
  const rows = (
    await db.query<ShopBot>(
      `select shop_id, bot_token, bot_username, bot_name, webhook_secret from shop_bots where shop_id = $1`,
      [shopId],
    )
  ).rows;
  return rows[0] ?? null;
}

type Fetch = typeof fetch;
async function call<T>(f: Fetch, token: string, method: string, body?: unknown): Promise<T> {
  const res = await f(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const json = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
  if (!res.ok || !json?.ok) throw new Error(`Telegram ${method} failed: ${json?.description ?? res.status}`);
  return json.result as T;
}

export type ConnectResult =
  | { ok: true; username: string; name: string }
  | { ok: false; error: "bad_token" | "taken" | "telegram" };

/** Check the token with getMe, point the webhook at this shop's route with a new secret, then store it. */
export async function connectShopBot(
  db: Db,
  shopId: string,
  rawToken: string,
  site: string,
  f: Fetch = fetch,
): Promise<ConnectResult> {
  const token = findBotToken(rawToken);
  if (!token) return { ok: false, error: "bad_token" };
  const taken = (await db.query(`select 1 from shop_bots where bot_token = $1 and shop_id <> $2`, [token, shopId])).rows;
  if (taken.length) return { ok: false, error: "taken" };
  let me: { username?: string; first_name?: string };
  try {
    me = await call(f, token, "getMe");
  } catch {
    return { ok: false, error: "bad_token" };
  }
  const secret = randomBytes(24).toString("hex");
  try {
    await call(f, token, "setWebhook", {
      url: `${site.replace(/\/$/, "")}/api/telegram/webhook/${shopId}`,
      secret_token: secret,
      allowed_updates: ["message"],
    });
  } catch (e) {
    console.error("telegram: setWebhook", e);
    return { ok: false, error: "telegram" };
  }
  const username = me.username ?? "";
  const name = me.first_name ?? username;
  await db.query(
    `insert into shop_bots (shop_id, bot_token, bot_username, bot_name, webhook_secret) values ($1, $2, $3, $4, $5)
     on conflict (shop_id) do update set bot_token = excluded.bot_token, bot_username = excluded.bot_username,
       bot_name = excluded.bot_name, webhook_secret = excluded.webhook_secret, created_at = now()`,
    [shopId, token, username, name, secret],
  );
  return { ok: true, username, name };
}

/** Remove the webhook (best effort: a revoked token must still disconnect) and forget the token. */
export async function disconnectShopBot(db: Db, shopId: string, f: Fetch = fetch): Promise<void> {
  const bot = await shopBot(db, shopId);
  if (!bot) return;
  try {
    await call(f, bot.bot_token, "deleteWebhook");
  } catch (e) {
    console.error("telegram: deleteWebhook", e);
  }
  await db.query(`delete from shop_bots where shop_id = $1`, [shopId]);
}
