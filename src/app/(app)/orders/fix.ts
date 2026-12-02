// The one door from the seller app to order writes. B2 never writes orders itself (#32): each call goes to a B1
// function that runs in one transaction, moves stock and logs for undo. Until those land (.builder/to-b1-P07.md),
// every fix throws NotReady and the UI says so. Tests pass a stub.
import type { Db } from "@/lib/orders";

export type OrderFixes = {
  /** Apply a needs_review change/cancel message to `orderId`, one of its candidate orders. */
  resolveChange(db: Db, shopId: string, messageId: string, orderId: string): Promise<void>;
  cancelOrder(db: Db, shopId: string, orderId: string): Promise<void>;
  /** Collected: stock stays taken. */
  markDone(db: Db, shopId: string, orderId: string): Promise<void>;
};

export type FixResult = { ok: true } | { ok: false; error: "not_ready" | "refused" | "failed" };

export class NotReady extends Error {
  constructor(what: string) {
    super(`${what}: waiting on B1`);
    this.name = "NotReady";
  }
}

const notYet = (what: string) => async () => {
  throw new NotReady(what);
};

/** Swap each entry for B1's export when it merges. */
export const b1Fixes: OrderFixes = {
  resolveChange: notYet("resolveChange"),
  cancelOrder: notYet("cancelOrder"),
  markDone: notYet("markDone"),
};

/** Run one fix and turn its outcome into what the button shows. */
export async function runFix(fix: () => Promise<void>): Promise<FixResult> {
  try {
    await fix();
    return { ok: true };
  } catch (e) {
    if (e instanceof NotReady) return { ok: false, error: "not_ready" };
    console.error("orders: fix failed", e);
    return { ok: false, error: "failed" };
  }
}
