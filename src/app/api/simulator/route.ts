// POST {shopId, text}: a message typed on the Try demo's fake phone. channel = 'simulator': labelled, never counted.
import { NextResponse } from "next/server";
import { z } from "zod";
import { simulatorMessage } from "@/lib/demo";
import { processMessage } from "@/lib/process";
import { serverDb } from "@/lib/serverDb";
import { fail, ownShop } from "../demo/own";

const Body = z.object({ shopId: z.string(), text: z.string().trim().min(1).max(1000) });
export const maxDuration = 30;

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, "Type a message first (up to 1000 characters)");
  const own = await ownShop(body.data.shopId, false);
  if (!own) return fail(404, "Not your demo shop");
  try {
    return NextResponse.json(await processMessage(own.shop.id, simulatorMessage(body.data.text, new Date()), serverDb()));
  } catch (e) {
    console.error("simulator: process failed", e);
    return fail(500, "Could not process simulated message. Try again.");
  }
}
