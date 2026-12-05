// P07 Orders data layer on real Postgres (PGlite + schema.sql + seed.sql). Writes go through a stub of fix.ts.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { OrderFixes } from "@/app/(app)/orders/fix";
import { fixOrder, loadOrders } from "@/app/(app)/orders/orders";
import type { Db } from "@/lib/orders";
import { advanceOrder } from "@/lib/tracker";
import { undo } from "@/lib/undo";

const KUIH = "a0000000-0000-4000-8000-000000000001";
const AYU = "a0000000-0000-4000-8000-000000000051";
const DINA = "f0000000-0000-4000-8000-000000000001"; // 2 × Kuih lapis + 1 × Karipap, paid
const AINA = "f0000000-0000-4000-8000-000000000002"; // 2 × Seri muka
const AINA_KARIPAP = "f0000000-0000-4000-8000-000000000003"; // cancelled
const BEN = "f0000000-0000-4000-8000-000000000004"; // Seri muka 2 → 3, changed = true
const SERI_MUKA = "b0000000-0000-4000-8000-000000000001";

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;

let pg: PGlite;
let db: Db;

beforeEach(async () => {
  pg = new PGlite();
  await pg.exec(SUPABASE_STUB);
  await pg.exec(readFileSync("supabase/schema.sql", "utf8"));
  await pg.exec(readFileSync("supabase/seed.sql", "utf8"));
  db = { query: (sql, params) => pg.query(sql, params), transaction: (fn) => pg.transaction((tx) => fn(tx)) } as Db;
}, 60_000);
afterEach(async () => {
  await pg?.close();
});

/** Log Ben's 2 → 3 change the way B1's applyAi does; `asString` = the live jsonb-string shape. */
const logBenChange = (asString = false) => {
  const before = { id: BEN, pickup_at: null, lines: [{ order_id: BEN, item_id: SERI_MUKA, qty: 2, unit_price: 12 }] };
  return db.query(`
    insert into activity_log (shop_id, actor, kind, entity, entity_id, before, after)
    values ($1, 'ai', 'order_changed', 'orders', $2, $3::jsonb, null)`,
    [KUIH, BEN, asString ? JSON.stringify(JSON.stringify(before)) : JSON.stringify(before)]);
};

describe("Orders", () => {
  it("live orders come first by pickup with DB totals; a cancelled one is listed apart", async () => {
    const { live, closed } = await loadOrders(db, KUIH);
    expect(live.map((o) => [o.id, o.customer, o.total])).toEqual([[DINA, "Dina", 28], [AINA, "Aina", 24], [BEN, "Ben", 36]]);
    expect(closed.map((o) => [o.id, o.status])).toEqual([[AINA_KARIPAP, "cancelled"]]);
  });

  it("a changed order shows before → after per item from the activity log", async () => {
    await logBenChange();
    const ben = (await loadOrders(db, KUIH)).live.find((o) => o.id === BEN)!;
    expect(ben.change).toEqual([{ item: "Seri muka", before: 2, after: 3 }]);
  });

  it("reads a before snapshot stored as a jsonb string (live data) the same way", async () => {
    await logBenChange(true);
    const ben = (await loadOrders(db, KUIH)).live.find((o) => o.id === BEN)!;
    expect(ben.change).toEqual([{ item: "Seri muka", before: 2, after: 3 }]);
  });

  it("no change logged: no before/after", async () => {
    const { live } = await loadOrders(db, KUIH);
    expect(live.map((o) => o.change)).toEqual([null, null, null]);
  });
});

function stubFixes() {
  const calls: string[][] = [];
  const run = (name: string) => async (_db: Db, ...args: string[]) => {
    calls.push([name, ...args]);
    return { status: "processed" as const, order_id: null, reason: null, candidate_order_ids: [] };
  };
  const fixes: OrderFixes = { resolveChange: run("resolveChange"), cancelOrder: run("cancelOrder"), markDone: run("markDone") };
  return { fixes, calls };
}

describe("Orders: cancel and mark done", () => {
  it("each button asks B1 for that order", async () => {
    const { fixes, calls } = stubFixes();
    expect(await fixOrder(db, KUIH, AINA, "cancel", fixes)).toEqual({ ok: true });
    expect(await fixOrder(db, KUIH, DINA, "done", fixes)).toEqual({ ok: true });
    expect(calls).toEqual([["cancelOrder", KUIH, AINA], ["markDone", KUIH, DINA]]);
  });

  it("another shop's order, a closed order or a bad id is refused without calling B1", async () => {
    const { fixes, calls } = stubFixes();
    expect(await fixOrder(db, AYU, AINA, "cancel", fixes)).toEqual({ ok: false, error: "refused" });
    expect(await fixOrder(db, KUIH, AINA_KARIPAP, "done", fixes)).toEqual({ ok: false, error: "refused" });
    expect(await fixOrder(db, KUIH, "nope", "cancel", fixes)).toEqual({ ok: false, error: "refused" });
    expect(calls).toEqual([]);
  });

  it("with B1's real functions, cancel and collected change the order", async () => {
    expect(await fixOrder(db, KUIH, AINA, "cancel")).toEqual({ ok: true });
    expect(await fixOrder(db, KUIH, DINA, "done")).toEqual({ ok: true });
    const { live, closed } = await loadOrders(db, KUIH);
    expect(live.map((o) => o.id)).toEqual([BEN]);
    expect(closed.map((o) => [o.id, o.status]).sort()).toEqual(
      [[DINA, "done"], [AINA, "cancelled"], [AINA_KARIPAP, "cancelled"]].sort());
  });
});

describe("Orders: what Undo would undo (#157)", () => {
  const find = async (id: string) => {
    const { live, closed } = await loadOrders(db, KUIH);
    return [...live, ...closed].find((o) => o.id === id)!;
  };

  it("nothing to undo on an order nobody has touched", async () => {
    expect((await find(AINA)).undo).toBeNull();
  });

  it("a cancelled order offers to undo the cancel; undoing it opens the order again with nothing left to undo", async () => {
    await fixOrder(db, KUIH, AINA, "cancel");
    const card = await find(AINA);
    expect(card.status).toBe("cancelled");
    expect(card.undo).toEqual({ id: expect.any(Number), kind: "order_cancelled" });

    await undo(db, KUIH, card.undo!.id);
    const again = await find(AINA);
    expect(again.status).toBe("open");
    expect(again.undo).toBeNull();
  });

  it("steps back one change at a time: collected first, then the AI's change before it", async () => {
    await logBenChange();
    expect((await find(BEN)).undo).toMatchObject({ kind: "order_changed" });
    await fixOrder(db, KUIH, BEN, "done");
    const done = await find(BEN);
    expect(done.undo).toMatchObject({ kind: "order_done" });

    await undo(db, KUIH, done.undo!.id);
    const back = await find(BEN);
    expect(back.status).toBe("open");
    expect(back.undo).toMatchObject({ kind: "order_changed" });
  });

  it("a status tap offers Undo status; undoing it goes back a step (#207)", async () => {
    await advanceOrder(db, KUIH, AINA);
    const card = await find(AINA);
    expect(card).toMatchObject({ track: "preparing", undo: { kind: "order_stage" } });
    await undo(db, KUIH, card.undo!.id);
    expect(await find(AINA)).toMatchObject({ track: "received", undo: null });
  });

  it("an order the AI made is not offered for undo (Cancel does that job)", async () => {
    await db.query(`insert into activity_log (shop_id, actor, kind, entity, entity_id, before, after)
                    values ($1, 'ai', 'order_created', 'orders', $2, null, null)`, [KUIH, AINA]);
    expect((await find(AINA)).undo).toBeNull();
  });
});
