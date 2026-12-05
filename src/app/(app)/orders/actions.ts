"use server";
// Order buttons. The data layer checks the order is this shop's and live; the write itself is B1's (fix.ts).
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { serverDb } from "@/lib/serverDb";
import { advanceOrder, sendNotice, type NoticeResult } from "@/lib/tracker";
import { undo } from "@/lib/undo";
import { currentShopId } from "../inbox/shop";
import { runFix, type FixResult } from "./fix";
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

/** Undo one activity_log row of the signed-in seller's shop (e.g. the latest change on an order card). */
export async function undoChange(activityId: number): Promise<FixResult> {
  try {
    const shopId = await currentShopId();
    const r = await runFix(() => undo(serverDb(), shopId, Number(activityId)));
    if (r.ok) {
      revalidatePath("/orders");
      revalidatePath("/tonight");
    }
    return r;
  } catch (e) {
    unstable_rethrow(e); // signed out: let the redirect to /login through
    console.error("orders: undo failed", e);
    return { ok: false, error: "failed" };
  }
}

/** One tap: the order's next tracker step (Ready → Collected goes through markDone). */
export async function advanceAction(orderId: string): Promise<FixResult> {
  try {
    const shopId = await currentShopId();
    const r = await runFix(() => advanceOrder(serverDb(), shopId, String(orderId)));
    if (r.ok) {
      revalidatePath("/orders");
      revalidatePath("/tonight");
    }
    return r;
  } catch (e) {
    unstable_rethrow(e); // signed out: let the redirect to /login through
    console.error("orders: advance failed", e);
    return { ok: false, error: "failed" };
  }
}

/** The seller tapped Send on a status notice: Telegram bot or email. WhatsApp goes from the seller's phone instead. */
export async function notifyAction(orderId: string, text: string): Promise<NoticeResult> {
  try {
    return await sendNotice(serverDb(), await currentShopId(), String(orderId), String(text));
  } catch (e) {
    unstable_rethrow(e);
    console.error("orders: notify failed", e);
    return { ok: false, error: "failed" };
  }
}
