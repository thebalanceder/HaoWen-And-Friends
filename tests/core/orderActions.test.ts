// Seller order taps for P07 (#78) on real Postgres (PGlite + schema.sql + seed.sql).
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cancelOrder, markDone, resolveChange } from "@/lib/orderActions";
import { undo } from "@/lib/undo";

const KUIH = "a0000000-0000-4000-8000-000000000001";
const AINA = "d0000000-0000-4000-8000-000000000001";
const AINA_ORDER = "f0000000-0000-4000-8000-000000000002"; // open, seri muka x2
const AINA_CANCELLED = "f0000000-0000-4000-8000-000000000003";
const SECOND = "f0000000-0000-4000-8000-0000000000a2"; // a second open seri muka order (made in beforeEach)
const SERI_MUKA = "b0000000-0000-4000-8000-000000000001";
const MSG = "e0000000-0000-4000-8000-0000000000a1";

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;
const CHANGE = {
  label: "change", lines: [{ item: "seri muka", qty: 4 }], pickup: null, payment_method: null,
  change: { op: "set_qty", target: { item: "seri muka", pickup: null } }, confidence: 0.9, draft: "Baik, jadi 4 kotak ya.",
};

let db: PGlite;
const one = async <T = any>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const qty = async (orderId: string) => (await one<{ qty: number }>(`select qty from order_lines where order_id = $1`, [orderId]))?.qty;
const status = async (table: string, id: string) => (await one<{ status: string }>(`select status from ${table} where id = $1`, [id])).status;
const stock = async () => Number((await one(`select stock_qty from items where id = $1`, [SERI_MUKA])).stock_qty);

/** An ambiguous change message as processMessage stores it; `asString` mimics the old jsonb-string writer. */
async function ambiguous(ai: object = CHANGE, asString = false) {
  const j = JSON.stringify({ ai, reason: "ambiguous_order", candidate_order_ids: [AINA_ORDER, SECOND] });
  await db.query(`insert into messages (id, shop_id, customer_id, direction, channel, text, sent_at, label, ai_json, status)
    values ($1, $2, $3, 'in', 'paste', 'seri muka jadi 4', now(), 'change', ${asString ? "to_jsonb($4::text)" : "$4::jsonb"}, 'needs_review')`,
    [MSG, KUIH, AINA, j]);
}

beforeEach(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync("supabase/schema.sql", "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  await db.query(`insert into orders (id, shop_id, customer_id, pickup_at) values ($1, $2, $3, now() + interval '2 days')`, [SECOND, KUIH, AINA]);
  await db.query(`insert into order_lines (order_id, item_id, qty, unit_price) values ($1, $2, 1, 12)`, [SECOND, SERI_MUKA]);
}, 60_000);
afterEach(async () => { await db?.close(); });

describe("resolveChange", () => {
  it("applies the change to the picked order, message processed with a draft, undoable", async () => {
    await ambiguous();
    const o = await resolveChange(db, KUIH, MSG, SECOND);
    expect(o).toMatchObject({ status: "processed", order_id: SECOND });
    expect([await qty(SECOND), await qty(AINA_ORDER)]).toEqual([4, 2]);
    expect(await status("messages", MSG)).toBe("processed");
    expect(await one(`select text from messages where reply_to = $1 and status = 'draft'`, [MSG])).toEqual({ text: CHANGE.draft });
    const log = await one<{ id: number }>(`select id from activity_log where kind = 'order_changed' and entity_id = $1`, [SECOND]);
    await undo(db, KUIH, log.id);
    expect(await qty(SECOND)).toBe(1);
  });

  it("reads ai_json stored as a jsonb string", async () => {
    await ambiguous(CHANGE, true);
    expect(await resolveChange(db, KUIH, MSG, AINA_ORDER)).toMatchObject({ status: "processed", order_id: AINA_ORDER });
    expect(await qty(AINA_ORDER)).toBe(4);
  });

  it("a cancel releases the picked order's stock", async () => {
    await db.query(`update items set stock_qty = 5 where id = $1`, [SERI_MUKA]);
    await ambiguous({ ...CHANGE, label: "cancel", lines: [], change: null });
    await resolveChange(db, KUIH, MSG, AINA_ORDER);
    expect(await status("orders", AINA_ORDER)).toBe("cancelled");
    expect(await stock()).toBe(7);
  });

  it("short of stock: still needs a look, order and message unchanged", async () => {
    await db.query(`update items set stock_qty = 1 where id = $1`, [SERI_MUKA]); // 2 held + 1 left < 4
    await ambiguous();
    expect(await resolveChange(db, KUIH, MSG, AINA_ORDER)).toMatchObject({ status: "needs_review", reason: "not_enough_stock" });
    expect(await qty(AINA_ORDER)).toBe(2);
    expect(await status("messages", MSG)).toBe("needs_review");
  });

  it("picked order closed meanwhile: target_closed, message still needs a look (#93)", async () => {
    await ambiguous();
    await cancelOrder(db, KUIH, SECOND);
    expect(await resolveChange(db, KUIH, MSG, SECOND)).toMatchObject({ status: "needs_review", reason: "target_closed" });
    expect(await qty(AINA_ORDER)).toBe(2);
    expect(await status("messages", MSG)).toBe("needs_review");
  });

  it("refuses an order that isn't a candidate", async () => {
    await ambiguous();
    await expect(resolveChange(db, KUIH, MSG, AINA_CANCELLED)).rejects.toThrow(/not a candidate/);
    expect(await status("messages", MSG)).toBe("needs_review");
  });

  it("refuses a message that isn't needs_review (e.g. already resolved)", async () => {
    await ambiguous();
    await resolveChange(db, KUIH, MSG, SECOND);
    await expect(resolveChange(db, KUIH, MSG, AINA_ORDER)).rejects.toThrow(/not needs_review/);
    expect(await qty(AINA_ORDER)).toBe(2);
  });

  it("refuses another shop's message", async () => {
    await ambiguous();
    await expect(resolveChange(db, "a0000000-0000-4000-8000-000000000051", MSG, SECOND)).rejects.toThrow(/not found/);
  });
});

describe("cancelOrder / markDone", () => {
  it("cancel releases stock, logs order_cancelled; undo takes it back", async () => {
    await db.query(`update items set stock_qty = 5 where id = $1`, [SERI_MUKA]);
    const id = await cancelOrder(db, KUIH, AINA_ORDER);
    expect(await status("orders", AINA_ORDER)).toBe("cancelled");
    expect(await stock()).toBe(7);
    expect(await one(`select kind, actor from activity_log where id = $1`, [id])).toEqual({ kind: "order_cancelled", actor: "seller" });
    await undo(db, KUIH, id);
    expect([await status("orders", AINA_ORDER), await stock()]).toEqual(["open", 5]);
  });

  it("done keeps stock, logs order_done; undo reopens it", async () => {
    await db.query(`update items set stock_qty = 5 where id = $1`, [SERI_MUKA]);
    const id = await markDone(db, KUIH, AINA_ORDER);
    expect([await status("orders", AINA_ORDER), await stock()]).toEqual(["done", 5]);
    expect(await one(`select kind from activity_log where id = $1`, [id])).toEqual({ kind: "order_done" });
    await undo(db, KUIH, id);
    expect([await status("orders", AINA_ORDER), await stock()]).toEqual(["open", 5]);
  });

  it("refuses an order that isn't open, or belongs to another shop", async () => {
    await expect(cancelOrder(db, KUIH, AINA_CANCELLED)).rejects.toThrow(/not open/);
    await expect(markDone(db, KUIH, AINA_CANCELLED)).rejects.toThrow(/not open/);
    await expect(markDone(db, "a0000000-0000-4000-8000-000000000051", AINA_ORDER)).rejects.toThrow(/not open/);
    expect(await status("orders", AINA_ORDER)).toBe("open");
  });
});
