// F13 activity log + Undo on real Postgres (PGlite + schema.sql + seed.sql). C60-C62.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cancelOrder } from "@/lib/orderActions";
import { moveStock, OutOfStock } from "@/lib/orders";
import { logActivity, orderSnapshot, undo } from "@/lib/undo";

const KUIH = "a0000000-0000-4000-8000-000000000001";
const AINA_ORDER = "f0000000-0000-4000-8000-000000000002"; // open, seri muka x2
const SERI_MUKA = "b0000000-0000-4000-8000-000000000001";
const AYU = "a0000000-0000-4000-8000-000000000051"; // another shop

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;

let db: PGlite;
const one = async <T = any>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const lines = async (orderId: string) =>
  (await db.query<{ qty: number }>(`select qty from order_lines where order_id = $1 order by item_id`, [orderId])).rows.map((r) => r.qty);

/** Apply `change` to an order and log it like the order rules do. */
async function changeOrder(kind: string, orderId: string, change: string) {
  const before = await orderSnapshot(db, orderId);
  await db.exec(change);
  return logActivity(db, { shopId: KUIH, actor: "ai", kind, entity: "orders", entityId: orderId, before, after: await orderSnapshot(db, orderId) });
}

beforeEach(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync("supabase/schema.sql", "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
}, 60_000);
afterEach(async () => { await db?.close(); });

describe("guarded stock (#42)", () => {
  const stock = async () => Number((await one(`select stock_qty from items where id = $1`, [SERI_MUKA])).stock_qty);

  it("moveStock refuses a hold larger than what is left and leaves stock untouched", async () => {
    await db.query(`update items set stock_qty = 1 where id = $1`, [SERI_MUKA]);
    const err = await moveStock(db, AINA_ORDER, new Map()).catch((e) => e); // takes 2 out of 1
    expect(err).toBeInstanceOf(OutOfStock);
    expect(err.names).toEqual(["Seri muka"]);
    expect(await stock()).toBe(1);
  });

  it("an undo that would oversell is refused and rolled back", async () => {
    await db.query(`update items set stock_qty = 0 where id = $1`, [SERI_MUKA]);
    const id = await changeOrder("order_changed", AINA_ORDER, `update order_lines set qty = 1 where order_id = '${AINA_ORDER}'`);
    await expect(undo(db, KUIH, id)).rejects.toThrow(/not enough stock to undo/);
    expect(await lines(AINA_ORDER)).toEqual([1]);
    expect(await stock()).toBe(0);
  });
});

describe("undo", () => {
  const stockLeft = async () => Number((await one(`select stock_qty from items where id = $1`, [SERI_MUKA])).stock_qty);

  it("#157 cancel then undo: order open again with its stock held", async () => {
    await db.query(`update items set stock_qty = 3 where id = $1`, [SERI_MUKA]); // 3 left, the order holds 2
    const id = await cancelOrder(db, KUIH, AINA_ORDER);
    expect(await stockLeft()).toBe(5);
    await undo(db, KUIH, id);
    expect(await one(`select status from orders where id = $1`, [AINA_ORDER])).toEqual({ status: "open" });
    expect(await stockLeft()).toBe(3);
  });

  it("#157 undo with another shop's activity id is refused and changes nothing", async () => {
    const id = await cancelOrder(db, KUIH, AINA_ORDER);
    await expect(undo(db, AYU, id)).rejects.toThrow("not found");
    expect(await one(`select status from orders where id = $1`, [AINA_ORDER])).toEqual({ status: "cancelled" });
    expect(await one(`select count(*)::int as n from activity_log where undoes = $1`, [id])).toEqual({ n: 0 });
  });

  it("undo back onto a full day leaves the order over_capacity (#48)", async () => {
    const id = await changeOrder("order_changed", AINA_ORDER, `update orders set pickup_at = '2027-01-09T10:00:00+08:00' where id = '${AINA_ORDER}'`);
    await db.query(`update items set daily_capacity = 1 where id = $1`, [SERI_MUKA]); // its old day is now full
    await undo(db, KUIH, id);
    expect(await one(`select status from orders where id = $1`, [AINA_ORDER])).toEqual({ status: "over_capacity" });
  });

  it("C60 undo a cancel: order back to open, new undo row, original kept", async () => {
    const id = await changeOrder("order_cancelled", AINA_ORDER, `update orders set status = 'cancelled' where id = '${AINA_ORDER}'`);
    const undoId = await undo(db, KUIH, id);
    expect(await one(`select status from orders where id = $1`, [AINA_ORDER])).toEqual({ status: "open" });
    const row = await one(`select kind, actor, entity_id, undoes, before->>'status' as b, after->>'status' as a from activity_log where id = $1`, [undoId]);
    expect(row).toEqual({ kind: "undo", actor: "seller", entity_id: AINA_ORDER, undoes: id, b: "cancelled", a: "open" });
    expect(await one(`select kind from activity_log where id = $1`, [id])).toEqual({ kind: "order_cancelled" });
  });

  it("undo a change: restores lines and fields to the before state", async () => {
    const id = await changeOrder("order_changed", AINA_ORDER, `
      update order_lines set qty = 5 where order_id = '${AINA_ORDER}';
      update orders set changed = true, payment_method = 'transfer' where id = '${AINA_ORDER}';`);
    const before = await one(`select before from activity_log where id = $1`, [id]);
    await undo(db, KUIH, id);
    expect(await lines(AINA_ORDER)).toEqual([2]);
    expect(await orderSnapshot(db, AINA_ORDER)).toEqual(before.before);
  });

  it("undo a removed line puts it back", async () => {
    const id = await changeOrder("order_changed", AINA_ORDER, `delete from order_lines where order_id = '${AINA_ORDER}'`);
    await undo(db, KUIH, id);
    expect(await lines(AINA_ORDER)).toEqual([2]);
  });

  it("undo an order_created cancels the order", async () => {
    const id = await logActivity(db, { shopId: KUIH, actor: "ai", kind: "order_created", entity: "orders",
      entityId: AINA_ORDER, before: null, after: await orderSnapshot(db, AINA_ORDER) });
    await undo(db, KUIH, id);
    expect(await one(`select status from orders where id = $1`, [AINA_ORDER])).toEqual({ status: "cancelled" });
  });

  it("C61 the same row can only be undone once", async () => {
    const id = await changeOrder("order_cancelled", AINA_ORDER, `update orders set status = 'cancelled' where id = '${AINA_ORDER}'`);
    await undo(db, KUIH, id);
    await expect(undo(db, KUIH, id)).rejects.toThrow("already undone");
    expect(await one(`select count(*)::int as n from activity_log where undoes = $1`, [id])).toEqual({ n: 1 });
  });

  it("an undo can itself be undone (redo)", async () => {
    const id = await changeOrder("order_cancelled", AINA_ORDER, `update orders set status = 'cancelled' where id = '${AINA_ORDER}'`);
    await undo(db, KUIH, await undo(db, KUIH, id));
    expect(await one(`select status from orders where id = $1`, [AINA_ORDER])).toEqual({ status: "cancelled" });
  });

  it("C62 a sent reply can't be undone", async () => {
    const id = await logActivity(db, { shopId: KUIH, actor: "seller", kind: "reply_sent", entity: "messages", entityId: null, before: null, after: null });
    await expect(undo(db, KUIH, id)).rejects.toThrow("messages can't be unsent");
    expect(await one(`select count(*)::int as n from activity_log where undoes = $1`, [id])).toEqual({ n: 0 });
  });

  it("unknown activity id is refused", async () => {
    await expect(undo(db, KUIH, 999_999)).rejects.toThrow("not found");
  });
});
