// Per-shop Telegram bots: connect/disconnect (getMe, setWebhook, deleteWebhook), the per-shop webhook route
// (secret check, every chat goes to that shop, replies through its token), the shared bot's bare /start fix,
// the menu, the order-received auto reply and the seller's bot texts. Telegram is mocked; DB is PGlite.
import { pickupText } from "@/lib/replies";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  connectShopBot, DEFAULT_BOT_TEXTS, disconnectShopBot, fillText, saveShopTexts, shopBot, shopTexts,
} from "@/lib/channels/shopBot";
import {
  handleTelegramUpdate, MENU_KEYBOARD, menuPhotos, menuText, ORDER_KEYBOARD, receiveShopBotUpdate, receiveTelegramUpdate, sendApprovedReply, TelegramUpdate,
} from "@/lib/channels/telegram";
import { findBotToken } from "@/lib/channels/botToken";
import type { ProcessResult } from "@/lib/schemas";

const SHOP = "a0000000-0000-4000-8000-000000000001";
const SHOP2 = "a0000000-0000-4000-8000-000000000051";
const OWNER = "b0000000-0000-4000-8000-000000000001";
const TOKEN = "123456789:AAEexampleexampleexampleexample1234";
const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;
// The seeded order f…01 came from message e…01: 1 Karipap + 2 Kuih lapis, pickup 6 Dec 10:00.
const processed: ProcessResult = {
  message_id: "e0000000-0000-4000-8000-000000000001", status: "processed", ai: null,
  order_id: "f0000000-0000-4000-8000-000000000001", review_reason: null, candidate_order_ids: [],
};
const at = (id: number, text: string, chat = 777001) =>
  TelegramUpdate.parse({ update_id: id, message: { message_id: id, chat: { id: chat }, date: 1764720000 + id, text } });

/** A fake Telegram Bot API: records calls, answers ok unless `fail` names the method. */
function telegramApi(fail: string[] = []) {
  const calls: { token: string; method: string; body: Record<string, unknown> }[] = [];
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const [, token, method] = String(url).match(/bot([^/]+)\/(\w+)$/)!;
    calls.push({ token, method, body: JSON.parse(String(init?.body ?? "{}")) });
    const ok = !fail.includes(method);
    const result = method === "getMe" ? { username: "KakAinaBot", first_name: "Kak Aina Kuih" } : true;
    return new Response(JSON.stringify(ok ? { ok, result } : { ok, description: "Unauthorized" }), { status: ok ? 200 : 401 });
  });
  return { f: f as unknown as typeof fetch, calls };
}

describe("per-shop Telegram bots", () => {
  let db: PGlite;
  const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];

  beforeEach(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_STUB);
    await db.exec(readFileSync("supabase/schema.sql", "utf8"));
    await db.exec(readFileSync("supabase/seed.sql", "utf8"));
    await db.query(`update shops set owner_user_id = $1`, [OWNER]);
  }, 60_000);
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("connect checks the token with getMe, sets the shop's webhook with a fresh secret, and stores the bot", async () => {
    const api = telegramApi();
    expect(await connectShopBot(db, SHOP, ` ${TOKEN} `, "https://kedai.example/", api.f)).toEqual({
      ok: true, username: "KakAinaBot", name: "Kak Aina Kuih",
    });
    expect(api.calls.map((c) => c.method)).toEqual(["getMe", "setWebhook"]);
    const hook = api.calls[1].body;
    expect(hook.url).toBe(`https://kedai.example/api/telegram/webhook/${SHOP}`);
    const bot = await shopBot(db, SHOP);
    expect(bot).toMatchObject({ bot_token: TOKEN, bot_username: "KakAinaBot", bot_name: "Kak Aina Kuih" });
    expect(hook.secret_token).toBe(bot!.webhook_secret);
    expect(bot!.webhook_secret).toMatch(/^[0-9a-f]{48}$/);
  });

  it("finds the token inside BotFather's whole reply, and only an exact single token", async () => {
    const reply = `Done! Congratulations on your new bot.\nUse this token to access the HTTP API:\n${TOKEN}\nKeep your token secure.`;
    expect(findBotToken(reply)).toBe(TOKEN);
    expect(findBotToken(`${TOKEN} ${TOKEN.replace("1234", "9999")}`)).toBeNull(); // two tokens: ambiguous
    expect(findBotToken(`${TOKEN}/../getMe`)).toBe(TOKEN); // only the bare token ever comes back
    expect(findBotToken("123456789:short")).toBeNull();
    const api = telegramApi();
    expect(await connectShopBot(db, SHOP, reply, "https://k", api.f)).toMatchObject({ ok: true });
    expect((await shopBot(db, SHOP))!.bot_token).toBe(TOKEN);
  });

  it("connect refuses a malformed or rejected token, a bot used by another shop, and a failed setWebhook", async () => {
    const api = telegramApi();
    expect(await connectShopBot(db, SHOP, "not a token/../x", "https://k", api.f)).toEqual({ ok: false, error: "bad_token" });
    expect(api.calls).toHaveLength(0); // never reaches Telegram
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await connectShopBot(db, SHOP, TOKEN, "https://k", telegramApi(["getMe"]).f)).toEqual({ ok: false, error: "bad_token" });
    expect(await connectShopBot(db, SHOP, TOKEN, "https://k", telegramApi(["setWebhook"]).f)).toEqual({ ok: false, error: "telegram" });
    expect(await shopBot(db, SHOP)).toBeNull();
    await connectShopBot(db, SHOP, TOKEN, "https://k", api.f);
    expect(await connectShopBot(db, SHOP2, TOKEN, "https://k", api.f)).toEqual({ ok: false, error: "taken" });
    err.mockRestore();
  });

  it("disconnect deletes the webhook and the token, even when Telegram refuses", async () => {
    await connectShopBot(db, SHOP, TOKEN, "https://k", telegramApi().f);
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const api = telegramApi(["deleteWebhook"]);
    await disconnectShopBot(db, SHOP, api.f);
    expect(api.calls.map((c) => c.method)).toEqual(["deleteWebhook"]);
    expect(await shopBot(db, SHOP)).toBeNull();
    err.mockRestore();
  });

  it("the shop's webhook route checks that shop's secret, routes every chat to it and replies through its token", async () => {
    await connectShopBot(db, SHOP, TOKEN, "https://k", telegramApi().f);
    const secret = (await shopBot(db, SHOP))!.webhook_secret;
    vi.doMock("@/lib/serverDb", () => ({ serverDb: () => db }));
    const { POST } = await import("@/app/api/telegram/webhook/[shopId]/route");
    const api = telegramApi();
    vi.stubGlobal("fetch", api.f);
    const post = (shopId: string, s: string | null, body: unknown) =>
      POST(
        new Request(`https://k/api/telegram/webhook/${shopId}`, {
          method: "POST",
          headers: s ? { "x-telegram-bot-api-secret-token": s } : {},
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ shopId }) },
      );

    expect((await post(SHOP, "wrong", at(1, "/start"))).status).toBe(401);
    expect((await post(SHOP, null, at(1, "/start"))).status).toBe(401);
    expect((await post(SHOP2, secret, at(1, "/start"))).status).toBe(401); // SHOP2 has no bot
    expect((await post("not-a-uuid", secret, at(1, "/start"))).status).toBe(401);
    expect(api.calls).toHaveLength(0);

    // A chat linked to SHOP2 on the shared bot still lands in SHOP on SHOP's own bot.
    await db.query(`insert into telegram_chats (chat_id, shop_id) values ('777001', $1)`, [SHOP2]);
    const res = await post(SHOP, secret, at(1, "/start"));
    expect(await res.json()).toEqual({ ok: true, outcome: "asked_name" });
    expect(api.calls).toEqual([
      { token: TOKEN, method: "sendMessage", body: { chat_id: "777001", text: DEFAULT_BOT_TEXTS.ask_name } },
    ]);
    expect(await one(`select shop_id from customers where channel_ref = '777001'`)).toEqual({ shop_id: SHOP });
    vi.doUnmock("@/lib/serverDb");
  });

  it("update_ids are de-duplicated per bot, so two bots with the same update_id both get through", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    expect((await receiveShopBotUpdate(db, SHOP, TOKEN, at(5, "/start"), { send })).kind).toBe("asked_name");
    expect(await receiveShopBotUpdate(db, SHOP, TOKEN, at(5, "/start"), { send })).toEqual({
      kind: "ignored", reason: "duplicate update",
    });
    expect((await receiveShopBotUpdate(db, SHOP2, "999:x", at(5, "/start"), { send })).kind).toBe("asked_name");
    expect((await receiveTelegramUpdate(db, at(5, "/start"), SHOP, { send })).kind).toBe("asked_name");
  });

  it("each customer remembers the bot they last wrote to, so replies go back through it", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const bot = async () => (await one<{ telegram_bot: string }>(
      `select telegram_bot from customers where shop_id = $1 and channel_ref = '777001'`, [SHOP]))!.telegram_bot;
    await receiveShopBotUpdate(db, SHOP, TOKEN, at(1, "/start"), { send });
    expect(await bot()).toBe("own");
    await receiveTelegramUpdate(db, at(2, "/start"), SHOP, { send });
    expect(await bot()).toBe("shared");
    await handleTelegramUpdate(SHOP, at(3, "hi"), db, { send, process: vi.fn() }); // no bot given: unchanged
    expect(await bot()).toBe("shared");
  });

  it("approved replies and order updates for a shop with its own bot go through that bot", async () => {
    await connectShopBot(db, SHOP, TOKEN, "https://k", telegramApi().f);
    const c = await one<{ id: string }>(
      `insert into customers (shop_id, display_name, channel, channel_ref) values ($1, 'T', 'telegram', '888') returning id`, [SHOP]);
    const m = await one<{ id: string }>(
      `insert into messages (shop_id, customer_id, direction, channel, text, sent_at, status)
       values ($1, $2, 'out', 'telegram', 'Baik', now(), 'draft') returning id`, [SHOP, c!.id]);
    const api = telegramApi();
    vi.stubGlobal("fetch", api.f);
    await sendApprovedReply(db, SHOP, m!.id);
    expect(api.calls).toEqual([{ token: TOKEN, method: "sendMessage", body: { chat_id: "888", text: "Baik" } }]);
  });

  it("shared bot: a bare /start or /shop in a linked chat says which shop it is on and how to switch", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    await receiveTelegramUpdate(db, at(1, `/start ${SHOP2}`), undefined, { send });
    expect(send).toHaveBeenCalledTimes(1); // first link: just the greeting

    send.mockClear();
    expect((await receiveTelegramUpdate(db, at(2, "/start"), undefined, { send })).kind).toBe("asked_name");
    expect(send).toHaveBeenCalledTimes(2);
    const info = send.mock.calls[0][1] as string;
    expect(info).toContain((await one<{ name: string }>(`select name from shops where id = $1`, [SHOP2]))!.name);
    expect(info).toContain(SHOP2);
    expect(info).toMatch(/\/start/);
    expect(info).toMatch(/link/i);

    send.mockClear();
    expect(await receiveTelegramUpdate(db, at(3, "/shop"), undefined, { send })).toEqual({ kind: "shop_info", shop_id: SHOP2 });
    expect(send).toHaveBeenCalledOnce();

    // A start link with a different shop id re-links the chat.
    await receiveTelegramUpdate(db, at(4, `/start ${SHOP}`), undefined, { send });
    expect(await one(`select shop_id from telegram_chats where chat_id = '777001'`)).toEqual({ shop_id: SHOP });
  });

  it("menu lists only available items with DB prices, on welcome and when the customer types menu", async () => {
    await db.query(`update items set active = false where name = 'Karipap'`);
    await db.query(`update items set stock_qty = 0 where name = 'Seluar jeans'`);
    expect(await menuText(db, SHOP, "Menu:")).toBe("Menu:\n• Kuih lapis: RM10.00 / kotak\n• Seri muka: RM12.00 / kotak\n\n" +
      "Taip pesanan, cth: 2 Kuih lapis esok 10 pagi / Type your order, e.g. 2 Kuih lapis tomorrow 10am");
    expect(await menuText(db, SHOP2, "M")).not.toContain("jeans");
    expect(await menuText(db, SHOP, "Menu:\n{items}\nOrder now!")).toMatch(/^Menu:\n• Kuih lapis: RM10\.00 \/ kotak\n• Seri muka: RM12\.00 \/ kotak\nOrder now!\n/);

    const send = vi.fn().mockResolvedValue({ ok: true });
    const process = vi.fn();
    await handleTelegramUpdate(SHOP, at(1, "/start"), db, { send, process });
    await handleTelegramUpdate(SHOP, at(2, "Aina"), db, { send, process });
    expect(send).toHaveBeenLastCalledWith("777001", expect.stringMatching(/Aina[\s\S]*Seri muka: RM12\.00/), MENU_KEYBOARD);
    expect(await handleTelegramUpdate(SHOP, at(3, " Menu "), db, { send, process })).toMatchObject({ kind: "menu" });
    expect(send).toHaveBeenLastCalledWith("777001", expect.stringContaining("• Kuih lapis: RM10.00 / kotak"), MENU_KEYBOARD);
    for (const [i, word] of ["/menu", "harga?", "Price", "/menu@KedaiBot"].entries())
      expect(await handleTelegramUpdate(SHOP, at(10 + i, word), db, { send, process })).toMatchObject({ kind: "menu" });
    expect(process).not.toHaveBeenCalled();
    // a question that only mentions the price is an order message for the AI, not the menu
    await handleTelegramUpdate(SHOP, at(20, "harga karipap berapa"), db, { send, process: vi.fn().mockResolvedValue({ ...processed, order_id: null }) });
    expect(send).toHaveBeenCalledTimes(7);
    expect(process).not.toHaveBeenCalled();
  });

  it("menu photos: each available item with a photo goes first as a captioned photo, then the text menu", async () => {
    await db.query(`update items set photo_path = 'shop/seri.jpg' where name = 'Seri muka'`);
    await db.query(`update items set photo_path = 'shop/karipap.jpg', active = false where name = 'Karipap'`);
    expect(await menuPhotos(db, SHOP)).toEqual([{ path: "shop/seri.jpg", caption: "Seri muka: RM12.00 / kotak" }]);

    const order: string[] = [];
    const send = vi.fn(async (_c: string, t: string) => order.push(`text:${t.split(String.fromCharCode(10))[0]}`));
    const sendPhoto = vi.fn(async (_c: string, p: string) => { order.push(`photo:${p}`); if (p) throw new Error("telegram down"); });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    await handleTelegramUpdate(SHOP, at(1, "/start"), db, { send, sendPhoto });
    await handleTelegramUpdate(SHOP, at(2, "Aina"), db, { send, sendPhoto });
    expect(sendPhoto).not.toHaveBeenCalled(); // the welcome stays text only
    order.length = 0;
    // a failed photo still lets the text menu through
    expect(await handleTelegramUpdate(SHOP, at(3, "menu"), db, { send, sendPhoto })).toMatchObject({ kind: "menu" });
    expect(order).toEqual(["photo:shop/seri.jpg", expect.stringMatching(/^text:/)]);
    expect(sendPhoto).toHaveBeenCalledWith("777001", "shop/seri.jpg", "Seri muka: RM12.00 / kotak");
    quiet.mockRestore();
  });

  it("a message that creates an order gets the order-received reply right away; others get none", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    await handleTelegramUpdate(SHOP, at(1, "/start"), db, { send });
    await handleTelegramUpdate(SHOP, at(2, "Aina"), db, { send });
    send.mockClear();

    const out = await handleTelegramUpdate(SHOP, at(3, "nak 2 lapis 1 karipap"), db, {
      send, process: vi.fn().mockResolvedValue(processed),
    });
    expect(out).toMatchObject({ kind: "message", acknowledged: true });
    expect(send).toHaveBeenCalledOnce();
    const reply = send.mock.calls[0][1] as string;
    expect(reply).toContain("Aina");
    expect(reply).toContain("• 1 x Karipap — RM8.00");
    expect(reply).toContain("• 2 x Kuih lapis — RM20.00");
    expect(reply).toContain("RM28.00");
    // the seed picks up tomorrow 10:00 Malaysia time, so the date moves with the clock
    expect(reply).toContain(pickupText(`${new Date(Date.now() + 8 * 3600e3 + 864e5).toISOString().slice(0, 10)}T10:00:00+08:00`, "ms")); // as drafts write it
    expect(reply).toMatch(/confirm/);
    const token = (await one<{ t: string }>(`select track_token::text as t from orders where id = $1`, [processed.order_id]))!.t;
    expect(reply).toContain(`/track/${token}`); // the customer's tracking link, from the order's own token
    // The seller's confirmation still waits for Approve: the auto reply is not a draft or a sent message.
    expect(await one(`select count(*)::int as n from messages where text = $1`, [reply])).toEqual({ n: 0 });

    send.mockClear();
    const noOrder = { ...processed, order_id: null };
    expect(await handleTelegramUpdate(SHOP, at(4, "ada halal?"), db, { send, process: vi.fn().mockResolvedValue(noOrder) }))
      .toMatchObject({ acknowledged: false });
    // An order_id the message did not create (an edit to an older order) is not acknowledged as new.
    const edit = { ...processed, message_id: "e0000000-0000-4000-8000-000000000002" };
    expect(await handleTelegramUpdate(SHOP, at(5, "tukar 3 lapis"), db, { send, process: vi.fn().mockResolvedValue(edit) }))
      .toMatchObject({ acknowledged: false });
    expect(send).not.toHaveBeenCalled();
  });

  it("the seller's bot texts replace the defaults, with placeholders filled; empty means default", async () => {
    expect(fillText("Hi {name} from {shop}: {items} {total} {pickup} {other}", {
      name: "Aina", shop: "Kak Aina", items: "• 1 x A", total: "RM1.00", pickup: "-",
    })).toBe("Hi Aina from Kak Aina: • 1 x A RM1.00 - {other}");

    await saveShopTexts(db, SHOP, { ask_name: "Salam dari {shop}! Nama?", welcome: "  ", order_received: "OK {name}, {total}" });
    expect(await one(`select bot_texts from shops where id = $1`, [SHOP])).toEqual({
      bot_texts: { ask_name: "Salam dari {shop}! Nama?", order_received: "OK {name}, {total}" },
    });
    const shop = (await one<{ name: string }>(`select name from shops where id = $1`, [SHOP]))!.name;
    const send = vi.fn().mockResolvedValue({ ok: true });
    await handleTelegramUpdate(SHOP, at(1, "/start"), db, { send });
    expect(send).toHaveBeenLastCalledWith("777001", `Salam dari ${shop}! Nama?`);
    await handleTelegramUpdate(SHOP, at(2, "Aina"), db, { send });
    expect(send).toHaveBeenLastCalledWith("777001", expect.stringContaining("Thanks, Aina!"), MENU_KEYBOARD); // default welcome
    await handleTelegramUpdate(SHOP, at(3, "nak"), db, { send, process: vi.fn().mockResolvedValue(processed) });
    expect(send).toHaveBeenLastCalledWith("777001", "OK Aina, RM28.00", ORDER_KEYBOARD);
  });

  it("reads texts saved as a JSON string by the old save (run 7 N4)", async () => {
    await db.query(`update shops set bot_texts = to_jsonb($2::text) where id = $1`, [SHOP, JSON.stringify({ ask_name: "Hai {shop}!" })]);
    expect((await one<{ t: string }>(`select jsonb_typeof(bot_texts) as t from shops where id = $1`, [SHOP]))!.t).toBe("string");
    expect((await shopTexts(db, SHOP)).ask_name).toBe("Hai {shop}!");
  });
});
