// POST /api/telegram/webhook: Telegram calls this for every bot message. Verify the secret header,
// then hand the update to the adapter. Always 200 after auth so Telegram does not retry forever.
import { NextResponse } from "next/server";
import { serverDb } from "@/lib/serverDb";
import { hasSecret, receiveTelegramUpdate, TelegramUpdate } from "@/lib/channels/telegram";

export const maxDuration = 30;

export async function POST(req: Request) {
  if (!hasSecret(req.headers.get("x-telegram-bot-api-secret-token"), process.env.TELEGRAM_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "bad secret" }, { status: 401 });
  }
  const parsed = TelegramUpdate.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: true, ignored: "invalid update" });

  try {
    const outcome = await receiveTelegramUpdate(serverDb(), parsed.data, process.env.TELEGRAM_SHOP_ID);
    return NextResponse.json({ ok: true, outcome: outcome.kind });
  } catch (err) {
    console.error("telegram webhook", err);
    return NextResponse.json({ ok: true });
  }
}
