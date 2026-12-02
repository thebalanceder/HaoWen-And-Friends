"use server";
// Order buttons. The data layer checks the order is this shop's and live; the write itself is B1's (fix.ts).
import { revalidatePath } from "next/cache";
import { serverDb } from "@/lib/serverDb";
import { currentShopId } from "../inbox/shop";
import type { FixResult } from "./fix";
import { fixOrder } from "./orders";

export async function orderAction(orderId: string, kind: "cancel" | "done"): Promise<FixResult> {
  try {
    const r = await fixOrder(serverDb(), await currentShopId(), String(orderId), kind === "done" ? "done" : "cancel");
    if (r.ok) {
      revalidatePath("/orders");
      revalidatePath("/tonight");
    }
    return r;
  } catch (e) {
    console.error("orders: action failed", e);
    return { ok: false, error: "failed" };
  }
}
