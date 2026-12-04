// Seller taps on orders (P07): pick the order for an ambiguous change, cancel, mark done.
// Each runs in one transaction, keeps items.stock_qty in sync (held/moveStock, #32) and logs for Undo.
import { applyAi, finishMessage, held, moveStock, OutOfStock, type Db, type Outcome, type Query } from "./orders";
import { recheckDay } from "./capacity";
import { AiResult } from "./schemas";
import { logActivity, orderSnapshot } from "./undo";

/** Re-run a `needs_review` change/cancel against the order the seller picked from its candidates.
 *  Throws if the message isn't `needs_review` or `orderId` isn't one of its candidates. */
export async function resolveChange(db: Db, shopId: string, messageId: string, orderId: string): Promise<Outcome> {
  const run = () => db.transaction(async (tx) => {
    const m = (await tx.query<{ customer_id: string; status: string; ai_json: unknown }>(
      `select customer_id, status, ai_json from messages where id = $1 and shop_id = $2 for update`, [messageId, shopId])).rows[0];
    if (!m) throw new Error("message not found");
    if (m.status !== "needs_review") throw new Error(`message is ${m.status}, not needs_review`);
    // older rows hold ai_json as a jsonb string (#78), newer ones as an object
    const j = (typeof m.ai_json === "string" ? JSON.parse(m.ai_json) : m.ai_json) as { ai?: unknown; candidate_order_ids?: string[] } | null;
    if (!j?.candidate_order_ids?.includes(orderId)) throw new Error("order is not a candidate for this message");
    const ai = AiResult.parse(j.ai);
    if (ai.label !== "change" && ai.label !== "cancel") throw new Error(`message is a ${ai.label}, not a change or cancel`);
    const o = await applyAi(tx, shopId, m.customer_id, messageId, ai, orderId);
    if (o.status === "processed")
      await finishMessage(tx, messageId, "processed", o.draft ? { ...ai, draft: o.draft } : ai,
        { ai, reason: null, items: o.items, candidate_order_ids: [] });
    return o; // still needs a look (e.g. short of stock): the message keeps its candidates for another try
  });
  return run().catch((e) => {
    // a concurrent order took the stock: everything rolled back, the message stays needs_review
    if (!(e instanceof OutOfStock)) throw e;
    return { status: "needs_review", order_id: null, reason: "not_enough_stock", candidate_order_ids: [orderId], items: e.names };
  });
}

/** Set a live order's status and log it; returns the activity id (pass it to `undo`). */
async function setStatus(db: Db, shopId: string, orderId: string, status: "cancelled" | "done", kind: string) {
  return db.transaction(async (tx: Query) => {
    const live = await tx.query(`select 1 from orders where id = $1 and shop_id = $2 and status in ('open', 'over_capacity') for update`,
      [orderId, shopId]);
    if (!live.rows.length) throw new Error("order not found or not open");
    const before = await orderSnapshot(tx, orderId);
    const holds = await held(tx, orderId);
    await tx.query(`update orders set status = $2 where id = $1`, [orderId, status]);
    await moveStock(tx, orderId, holds); // cancelled gives its stock back; done keeps it (no-op)
    if (status === "cancelled") await recheckDay(tx, orderId);
    return logActivity(tx, { shopId, actor: "seller", kind, entity: "orders", entityId: orderId,
      before, after: await orderSnapshot(tx, orderId) });
  });
}

/** Cancel an open order: releases its stock, logs `order_cancelled`. Returns the activity id. */
export const cancelOrder = (db: Db, shopId: string, orderId: string) => setStatus(db, shopId, orderId, "cancelled", "order_cancelled");

/** Mark an open order collected: stock stays taken, logs `order_done`. Returns the activity id. */
export const markDone = (db: Db, shopId: string, orderId: string) => setStatus(db, shopId, orderId, "done", "order_done");
