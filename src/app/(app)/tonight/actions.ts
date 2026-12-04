"use server";
// One-tap fix for a message the AI couldn't place. pickOrder checks the order is one of the message's candidates.
// Draft replies (P08): approve sends a Telegram customer's reply through the bot, else records what the seller sent;
// discard drops it.
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { approveReply } from "@/lib/channels/telegram";
import { discardDraft, type ReplyResult } from "@/lib/replies";
import { serverDb } from "@/lib/serverDb";
import { currentShopId } from "../inbox/shop";
import type { FixResult } from "../orders/fix";
import { pickOrder } from "./tonight";

export type ReplyActionResult = ReplyResult | { ok: false; error: "failed" | "send_failed" };

/** Approve: a Telegram customer gets `text` through the bot; anyone else, the seller sends it (copy / WhatsApp). */
export async function approveDraftAction(draftId: string, text: string): Promise<ReplyActionResult> {
  return settleReply("approve", () =>
    currentShopId().then((shop) => approveReply(serverDb(), shop, String(draftId), String(text))));
}

export async function discardDraftAction(draftId: string): Promise<ReplyActionResult> {
  return settleReply("discard", () => currentShopId().then((shop) => discardDraft(serverDb(), shop, String(draftId))));
}

async function settleReply(what: string, run: () => Promise<ReplyActionResult>): Promise<ReplyActionResult> {
  try {
    const r = await run();
    // Tonight itself is not revalidated: the card keeps its "copied / sent" note until the next auto-refresh
    if (r.ok) revalidatePath("/inbox");
    return r;
  } catch (e) {
    unstable_rethrow(e); // signed out: let the redirect to /login through
    console.error(`tonight: ${what} failed`, e);
    return { ok: false, error: "failed" };
  }
}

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
    unstable_rethrow(e); // signed out: let the redirect to /login through
    console.error("tonight: pick failed", e);
    return { ok: false, error: "failed" };
  }
}
