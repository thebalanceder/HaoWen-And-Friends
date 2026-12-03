"use server";
// Order buttons. The data layer checks the order is this shop's and live; the write itself is B1's (fix.ts).
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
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
    unstable_rethrow(e); // signed out: let the redirect to /login through
    console.error("orders: action failed", e);
    return { ok: false, error: "failed" };
  }
}
