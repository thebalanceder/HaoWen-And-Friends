// POST /api/orders (#91): the order taps behind ownShop, on real Postgres (PGlite + schema.sql + seed.sql).
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KUIH = "a0000000-0000-4000-8000-000000000001"; // the visitor's shop
const OTHER = "a0000000-0000-4000-8000-000000000002"; // someone else's shop
const AINA_ORDER = "f0000000-0000-4000-8000-000000000002"; // Kuih's open order
const MSG = "e0000000-0000-4000-8000-0000000000a1";

let db: PGlite;
vi.mock("@/lib/serverDb", () => ({ serverDb: () => db }));
// RLS stand-in: the visitor only sees KUIH
vi.mock("@/app/api/demo/own", async (orig) => ({
  ...(await orig<object>()),
  ownShop: async (shop: unknown) => (shop === KUIH ? { db: null, shop: { id: KUIH, name: "Kuih Kak Ani" } } : null),
}));
const { POST } = await import("@/app/api/orders/route");

const call = (body: unknown) => POST(new Request("http://x/api/orders", { method: "POST", body: JSON.stringify(body) }));
const orderStatus = async (id: string) => (await db.query<{ status: string }>(`select status from orders where id = $1`, [id])).rows[0].status;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;`);
  await db.exec(readFileSync("supabase/schema.sql", "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
}, 60_000);
afterEach(async () => { await db?.close(); });

describe("POST /api/orders", () => {
  it("cancels and marks done the visitor's own order", async () => {
    const r = await call({ shop: KUIH, action: "done", orderId: AINA_ORDER });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ activityId: expect.any(Number) });
    expect(await orderStatus(AINA_ORDER)).toBe("done");
  });

  it("rejects a shop that isn't the visitor's", async () => {
    const r = await call({ shop: OTHER, action: "cancel", orderId: AINA_ORDER });
    expect(r.status).toBe(404);
    expect(await orderStatus(AINA_ORDER)).toBe("open");
  });

  it("rejects another shop's order, even from the visitor's own shop", async () => {
    const theirs = (await db.query<{ id: string }>(`select id from orders where shop_id <> $1 and status = 'open' limit 1`, [KUIH])).rows[0].id;
    const r = await call({ shop: KUIH, action: "cancel", orderId: theirs });
    expect(r.status).toBe(404);
    expect(await orderStatus(theirs)).toBe("open");
  });

  it("rejects another shop's message on resolve", async () => {
    const r = await call({ shop: KUIH, action: "resolve", messageId: MSG, orderId: AINA_ORDER });
    expect(r.status).toBe(404);
  });

  it("400 on a bad body", async () => {
    expect((await call({ shop: KUIH, action: "nuke", orderId: AINA_ORDER })).status).toBe(400);
    expect((await call({ shop: KUIH, action: "resolve", orderId: AINA_ORDER })).status).toBe(400);
  });
});
