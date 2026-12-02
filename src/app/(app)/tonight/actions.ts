"use server";
// One-tap fix for a message the AI couldn't place. pickOrder checks the order is one of the message's candidates.
import { revalidatePath } from "next/cache";
import { serverDb } from "@/lib/serverDb";
import { currentShopId } from "../inbox/shop";
import type { FixResult } from "../orders/fix";
import { pickOrder } from "./tonight";

export async function pickOrderAction(messageId: string, orderId: string): Promise<FixResult> {
  try {
    const r = await pickOrder(serverDb(), await currentShopId(), String(messageId), String(orderId));
    if (r.ok) {
      revalidatePath("/tonight");
      revalidatePath("/orders");
      revalidatePath("/inbox");
    }
    return r;
  } catch (e) {
    console.error("tonight: pick failed", e);
    return { ok: false, error: "failed" };
  }
}
