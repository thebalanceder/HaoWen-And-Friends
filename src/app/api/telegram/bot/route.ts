// GET /api/telegram/bot: the shared bot's @username, so Shop settings can show each seller's t.me link.
import { NextResponse } from "next/server";
import { botUsername } from "@/lib/channels/telegram";

export async function GET() {
  return NextResponse.json({ username: await botUsername() });
}
