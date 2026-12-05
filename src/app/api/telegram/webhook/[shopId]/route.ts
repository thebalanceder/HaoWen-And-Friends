// POST /api/telegram/webhook/<shop id>: a shop's own bot. Check that shop's secret, then every chat is that
// shop's and replies go through its token. Always 200 after auth so Telegram does not retry forever.
import { NextResponse } from "next/server";
import { hasSecret, receiveShopBotUpdate, TelegramUpdate } from "@/lib/channels/telegram";
import { shopBot } from "@/lib/channels/shopBot";
import { serverDb } from "@/lib/serverDb";

export const maxDuration = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request, { params }: { params: Promise<{ shopId: string }> }) {
  const { shopId } = await params;
  const db = serverDb();
  const bot = UUID.test(shopId) ? await shopBot(db, shopId) : null;
  if (!bot || !hasSecret(req.headers.get("x-telegram-bot-api-secret-token"), bot.webhook_secret)) {
    return NextResponse.json({ error: "bad secret" }, { status: 401 });
  }
  const parsed = TelegramUpdate.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: true, ignored: "invalid update" });

  try {
    const outcome = await receiveShopBotUpdate(db, shopId, bot.bot_token, parsed.data);
    return NextResponse.json({ ok: true, outcome: outcome.kind });
  } catch (err) {
    console.error("telegram shop webhook", err);
    return NextResponse.json({ ok: true });
  }
}
