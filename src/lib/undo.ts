// F13 activity log + Undo. The log is append-only: undo writes a NEW `undo` row that restores the
// entity's `before` snapshot; rows are never updated or deleted. A sent message can't be undone.
import { applyCapacity } from "./capacity";
import { held, moveStock, OutOfStock, type Db, type Query } from "./orders";

export type Activity = {
  shopId: string;
  actor: "ai" | "seller" | "system";
  kind: string; // order_created | order_changed | order_cancelled | payment_matched | label_changed | reply_sent | settings_saved | undo
  entity: string; // orders | payments | messages | shops | items
  entityId: string | null;
  before: unknown;
  after: unknown;
  undoes?: number;
};

const json = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v));

/** Append one row to the activity log; returns its id. */
export async function logActivity(q: Query, a: Activity): Promise<number> {
  const r = await q.query<{ id: number }>(`
    insert into activity_log (shop_id, actor, kind, entity, entity_id, before, after, undoes)
    values ($1, $2, $3, $4, $5, $6::text::jsonb, $7::text::jsonb, $8) returning id`,
    [a.shopId, a.actor, a.kind, a.entity, a.entityId, json(a.before), json(a.after), a.undoes ?? null]);
  return Number(r.rows[0].id);
}

/** An order with its lines, the shape stored in `before` / `after` (same as orders.ts logs). */
export async function orderSnapshot(q: Query, orderId: string): Promise<unknown> {
  return (await q.query<{ s: unknown }>(`
    select to_jsonb(o) || jsonb_build_object('lines',
      coalesce((select jsonb_agg(to_jsonb(l) order by l.item_id) from order_lines l where l.order_id = o.id), '[]')) as s
    from orders o where o.id = $1`, [orderId])).rows[0]?.s ?? null;
}

/** Undo one of `shopId`'s activity rows by restoring its `before` state. Returns the new `undo` row's id. Throws if refused. */
export async function undo(db: Db, shopId: string, activityId: number): Promise<number> {
  return db.transaction(async (tx) => {
    const row = (await tx.query<{ shop_id: string; kind: string; entity: string; entity_id: string | null; before: any }>(
      `select shop_id, kind, entity, entity_id, before from activity_log where id = $1`, [activityId])).rows[0];
    if (!row || row.shop_id !== shopId) throw new Error("activity not found"); // another shop's row looks missing
    if (row.kind === "reply_sent") throw new Error("messages can't be unsent");
    if ((await tx.query(`select 1 from activity_log where undoes = $1`, [activityId])).rows.length)
      throw new Error("already undone");
    // shortcut: only order rows are restorable; add payments/labels/settings here when their writers log activity
    if (row.entity !== "orders" || !row.entity_id) throw new Error(`can't undo ${row.kind} yet`);

    const id = row.entity_id;
    const current = await orderSnapshot(tx, id);
    const holds = await held(tx, id);
    if (row.before === null) {
      // undoing order_created: the order is cancelled (kept, never deleted)
      await tx.query(`update orders set status = 'cancelled' where id = $1`, [id]);
    } else if (row.kind === "order_stage") {
      // a status step only moved the stage: put it back and leave later changes (payment, lines) alone
      await tx.query(`update orders set stage = $2 where id = $1`, [id, row.before.stage]);
    } else {
      // shortcut: restoring an older change overwrites later ones
      // pay_status is never restored: no undoable action changes it, and a slip matched since must stay Paid
      await tx.query(`
        update orders o set pickup_at = b.pickup_at, payment_method = b.payment_method, status = b.status,
          changed = b.changed, stage = coalesce(b.stage, o.stage)
        from jsonb_populate_record(null::orders, $2::text::jsonb) b where o.id = $1`, [id, JSON.stringify(row.before)]);
      await tx.query(`delete from order_lines where order_id = $1`, [id]);
      await tx.query(`
        insert into order_lines (order_id, item_id, qty, unit_price)
        select $1, item_id, qty, unit_price from jsonb_populate_recordset(null::order_lines, $2::text::jsonb)`,
        [id, JSON.stringify(row.before.lines ?? [])]);
    }
    // stock_qty is what's left, so it follows the restored lines/status
    await moveStock(tx, id, holds).catch((e) => {
      throw e instanceof OutOfStock ? new Error(`not enough stock to undo (${e.names.join(", ")})`) : e;
    });
    await applyCapacity(tx, id); // the restored day may be full now: flips open <-> over_capacity
    // the unique index on `undoes` also refuses a concurrent second undo of the same row
    return logActivity(tx, { shopId: row.shop_id, actor: "seller", kind: "undo", entity: "orders", entityId: id,
      before: current, after: await orderSnapshot(tx, id), undoes: activityId });
  });
}
