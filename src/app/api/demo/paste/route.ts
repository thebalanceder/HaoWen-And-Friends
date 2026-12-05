// POST {shopId}: run the shop's sample WhatsApp chat through processMessage, as if the seller pasted it.
import { NextResponse } from "next/server";
import { sampleMessages } from "@/lib/demo";
import { processMessage } from "@/lib/process";
import { serverDb } from "@/lib/serverDb";
import { fail, ownShop } from "../own";

export const maxDuration = 60; // one ILMU call per message, run side by side

export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const shopId = typeof raw?.shopId === "string" ? raw.shopId.trim() : "";
  if (!shopId) return fail(400, "Choose a demo shop first");
  const own = await ownShop(shopId);
  if (!own) return fail(404, "Not your demo shop");
  try {
    const results = await Promise.all(
      sampleMessages(own.shop.name, new Date()).map((m) => processMessage(own.shop.id, m, serverDb())),
    );
    return NextResponse.json({ results });
  } catch (e) {
    console.error("demo: paste failed", e);
    return fail(500, "Could not read sample chats. Try again.");
  }
}
