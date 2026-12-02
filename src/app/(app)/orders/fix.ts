// The one door from the seller app to order writes. B2 never writes orders itself (#32): each call goes to B1's
// src/lib/orderActions.ts, which runs in one transaction, moves stock and logs for undo. Tests pass a stub.
import { cancelOrder, markDone, resolveChange } from "@/lib/orderActions";
import type { Db, Outcome } from "@/lib/orders";

export type OrderFixes = {
  /** Apply a needs_review change/cancel message to `orderId`, one of its candidate orders. */
  resolveChange(db: Db, shopId: string, messageId: string, orderId: string): Promise<Outcome>;
  /** Returns the activity id (for undo). */
  cancelOrder(db: Db, shopId: string, orderId: string): Promise<unknown>;
  /** Collected: stock stays taken. Returns the activity id (for undo). */
  markDone(db: Db, shopId: string, orderId: string): Promise<unknown>;
};

/** needs_look: B1 ran it but the message still needs the seller (e.g. short of stock); it stays in Needs a look. */
export type FixResult = { ok: true } | { ok: false; error: "needs_look" | "refused" | "failed" };

export const b1Fixes: OrderFixes = { resolveChange, cancelOrder, markDone };

/** Run one fix and turn its outcome into what the button shows. */
export async function runFix(fix: () => Promise<unknown>): Promise<FixResult> {
  try {
    const out = await fix();
    const stillOpen = typeof out === "object" && out !== null && (out as Outcome).status === "needs_review";
    return stillOpen ? { ok: false, error: "needs_look" } : { ok: true };
  } catch (e) {
    console.error("orders: fix failed", e);
    return { ok: false, error: "failed" };
  }
}
