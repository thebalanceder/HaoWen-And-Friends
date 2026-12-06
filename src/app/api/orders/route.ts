// POST /api/orders — the seller's order taps (#91) behind ownShop: cancel, done, or resolve an ambiguous change.
// serverDb skips RLS, so ownShop runs first; orderActions then scopes every row to that shop.
import { NextResponse } from "next/server";
import { z } from "zod";
import { cancelOrder, markDone, resolveChange } from "@/lib/orderActions";
import { serverDb } from "@/lib/serverDb";
import { fail, ownShop } from "../demo/own";

const Body = z.discriminatedUnion("action", [
  z.object({ shop: z.string(), action: z.enum(["cancel", "done"]), orderId: z.string().uuid() }),
  z.object({ shop: z.string(), action: z.literal("resolve"), orderId: z.string().uuid(), messageId: z.string().uuid() }),
]);

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Bad request");
  const b = parsed.data;
  const own = await ownShop(b.shop, false);
  if (!own) return fail(404, "Not your shop");
  const db = serverDb();
  try {
    if (b.action === "resolve") return NextResponse.json({ outcome: await resolveChange(db, own.shop.id, b.messageId, b.orderId) });
    const activityId = await (b.action === "done" ? markDone : cancelOrder)(db, own.shop.id, b.orderId);
    return NextResponse.json({ activityId });
  } catch (e) {
    const msg = (e as Error).message;
    // another shop's order reads as "order not found or not open"; both are 404 so ids from other shops leak nothing
    if (/not found/.test(msg)) return fail(404, msg);
    if (/not open|not needs_review|not a candidate|not a change/.test(msg)) return fail(409, msg);
    console.error("orders: action failed", e);
    return fail(500, "failed");
  }
}
