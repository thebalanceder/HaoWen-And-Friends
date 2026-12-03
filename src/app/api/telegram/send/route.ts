// POST /api/telegram/send {shopId, messageId}: the seller tapped Approve on a draft reply.
// Sends it through the bot and marks the message sent. Nothing is sent without this call.
import { NextResponse } from "next/server";
import { z } from "zod";
import { serverDb } from "@/lib/serverDb";
import { sendApprovedReply } from "@/lib/channels/telegram";
import { fail, ownShop } from "../../demo/own";

const Body = z.object({ shopId: z.string().min(1), messageId: z.string().min(1) });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Need shopId and messageId");
  const own = await ownShop(parsed.data.shopId);
  if (!own) return fail(404, "Not your shop");
  try {
    return NextResponse.json(await sendApprovedReply(serverDb(), own.shop.id, parsed.data.messageId));
  } catch (err) {
    return fail(400, (err as Error).message);
  }
}
