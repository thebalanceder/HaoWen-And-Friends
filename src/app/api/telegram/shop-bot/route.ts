// /api/telegram/shop-bot: a signed-in seller connects their own Telegram bot and edits the bot texts.
// GET ?shop=<id> → { bot: { username, name } | null, texts, defaults }   (the token never leaves the server)
// POST { shopId, token } → connect (getMe + setWebhook) · DELETE ?shop=<id> → disconnect · PUT { shopId, texts }
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  BotTextsInput, connectShopBot, DEFAULT_BOT_TEXTS, disconnectShopBot, saveShopTexts, shopBot, shopTexts,
} from "@/lib/channels/shopBot";
import { userDb } from "@/lib/db";
import type { Db } from "@/lib/orders";
import { serverDb } from "@/lib/serverDb";

const ShopId = z.string().uuid();
const ERRORS = {
  bad_token: "That token was not accepted by Telegram. Copy it again from BotFather.",
  taken: "This bot is already connected to another shop.",
  telegram: "Telegram did not accept the webhook. Try again in a minute.",
} as const;

/** The server db when the signed-in user owns the shop, else an error response. */
async function owned(shopId: unknown): Promise<{ db: Db; shopId: string } | NextResponse> {
  const id = ShopId.safeParse(shopId);
  if (!id.success) return NextResponse.json({ error: "Invalid shop" }, { status: 400 });
  const user = (await (await userDb()).auth.getUser()).data.user;
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const db = serverDb();
  const mine = (await db.query(`select 1 from shops where id = $1 and owner_user_id = $2`, [id.data, user.id])).rows;
  if (!mine.length) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  return { db, shopId: id.data };
}

async function state(db: Db, shopId: string) {
  const bot = await shopBot(db, shopId);
  const t = await shopTexts(db, shopId);
  return {
    bot: bot ? { username: bot.bot_username, name: bot.bot_name } : null,
    texts: t.saved,
    defaults: DEFAULT_BOT_TEXTS,
  };
}

export async function GET(req: Request) {
  const o = await owned(new URL(req.url).searchParams.get("shop"));
  if (o instanceof NextResponse) return o;
  return NextResponse.json(await state(o.db, o.shopId));
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { shopId?: unknown; token?: unknown } | null;
  const o = await owned(body?.shopId);
  if (o instanceof NextResponse) return o;
  if (typeof body?.token !== "string") return NextResponse.json({ error: ERRORS.bad_token }, { status: 400 });
  const res = await connectShopBot(o.db, o.shopId, body.token, new URL(req.url).origin);
  if (!res.ok) return NextResponse.json({ error: ERRORS[res.error] }, { status: res.error === "telegram" ? 502 : 400 });
  return NextResponse.json(await state(o.db, o.shopId));
}

export async function DELETE(req: Request) {
  const o = await owned(new URL(req.url).searchParams.get("shop"));
  if (o instanceof NextResponse) return o;
  await disconnectShopBot(o.db, o.shopId);
  return NextResponse.json(await state(o.db, o.shopId));
}

export async function PUT(req: Request) {
  const body = (await req.json().catch(() => null)) as { shopId?: unknown; texts?: unknown } | null;
  const o = await owned(body?.shopId);
  if (o instanceof NextResponse) return o;
  const texts = BotTextsInput.safeParse(body?.texts);
  if (!texts.success) return NextResponse.json({ error: "Invalid bot texts" }, { status: 400 });
  await saveShopTexts(o.db, o.shopId, texts.data);
  return NextResponse.json(await state(o.db, o.shopId));
}
