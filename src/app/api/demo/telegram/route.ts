// POST {shopId, text}: a message typed on the Try demo's Telegram phone, run through the real Telegram adapter.
// The bot's replies come back in the response instead of going to Telegram.
import { NextResponse } from "next/server";
import { z } from "zod";
import { demoTelegram } from "@/lib/channels/telegramDemo";
import { serverDb } from "@/lib/serverDb";
import { fail, ownShop } from "../own";

const Body = z.object({ shopId: z.string(), text: z.string().trim().min(1).max(1000) });
export const maxDuration = 30;

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, "Type a message first (up to 1000 characters)");
  const own = await ownShop(body.data.shopId);
  if (!own) return fail(404, "Not your demo shop");
  try {
    return NextResponse.json(await demoTelegram(own.shop.id, body.data.text, serverDb(), new Date()));
  } catch {
    return fail(500, "Could not process the Telegram message. Try again.");
  }
}
