// POST {shopId}: run the shop's sample WhatsApp chat through processMessage, as if the seller pasted it.
import { NextResponse } from "next/server";
import { sampleMessages } from "@/lib/demo";
import { processMessage } from "@/lib/process";
import { serverDb } from "@/lib/serverDb";
import { fail, ownShop } from "../own";

export const maxDuration = 60; // one ILMU call per message, run side by side

export async function POST(req: Request) {
  const own = await ownShop((await req.json().catch(() => ({}))).shopId);
  if (!own) return fail(404, "Not your demo shop");
  const results = await Promise.all(sampleMessages(own.shop.name, new Date()).map((m) => processMessage(own.shop.id, m, serverDb())));
  return NextResponse.json({ results });
}
