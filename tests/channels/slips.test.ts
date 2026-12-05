// P14 payment slips: the seeded right, wrong and duplicate slips -> matched, mismatch, duplicate.
// The slip reader is mocked (callJson); the DB is real Postgres (PGlite + schema.sql + seed.sql).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callJson } from "@/lib/ilmu";
import { matchPayment, readSlip, SlipRead } from "@/lib/payments";

vi.mock("@/lib/ilmu", async (orig) => ({ ...(await orig<typeof import("@/lib/ilmu")>()), callJson: vi.fn() }));

const SHOP = "a0000000-0000-4000-8000-000000000001";
const DINA = "d0000000-0000-4000-8000-000000000004";
const DINA_ORDER = "f0000000-0000-4000-8000-000000000001";
const DINA_SLIP = "e0000000-0000-4000-8000-000000000003";
const BEN = "d0000000-0000-4000-8000-000000000002";
const BEN_ORDER = "f0000000-0000-4000-8000-000000000004";
const BEN_SLIP = "e0000000-0000-4000-8000-000000000012";
const CHLOE = "d0000000-0000-4000-8000-000000000003";
const LAPIS = "b0000000-0000-4000-8000-000000000002";
const IMAGE = "data:image/png;base64,iVBORw0KGgo=";
const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;
const fx = (name: string) => JSON.parse(readFileSync(join(__dirname, "../fixtures/slips", name), "utf8"));

describe("P14 payment slips", () => {
  let db: PGlite;
  let today: string;
  const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
  const count = async (sql: string, params: unknown[] = []) => Number((await one<{ n: number }>(sql, params))!.n);

  beforeEach(async () => {
    vi.mocked(callJson).mockReset();
    db = new PGlite();
    await db.exec(SUPABASE_STUB);
    await db.exec(readFileSync("supabase/schema.sql", "utf8"));
    await db.exec(readFileSync("supabase/seed.sql", "utf8"));
    // start with the seeded orders but no payments: the test re-derives the seeded slips
    await db.exec(`delete from payments; update orders set pay_status = 'unpaid' where status <> 'cancelled'`);
    today = (await one<{ d: string }>(`select (now() at time zone 'Asia/Kuala_Lumpur')::date::text as d`))!.d;
  }, 60_000);

  const claim = (slip: SlipRead, imageHash: string | null) => ({
    amount: slip.amount, reference: slip.reference, paidOn: today, imageHash,
  });

  it("seeded right slip -> matched and the order becomes paid", async () => {
    const slip = SlipRead.parse(fx("right.json"));
    const out = await matchPayment(db, { shopId: SHOP, customerId: DINA, messageId: DINA_SLIP, ...claim(slip, "demo-hash-dina-28") });
    expect(out).toMatchObject({ result: "matched", order_id: DINA_ORDER, amount: 28, expected: 28 });
    expect(await one(`select pay_status from orders where id = $1`, [DINA_ORDER])).toEqual({ pay_status: "paid" });
    const p = await one<{ result: string; amount: string; reference: string; image_hash: string }>(
      `select result, amount, reference, image_hash from payments where id = $1`, [out.payment_id]);
    expect(p).toMatchObject({ result: "matched", reference: "MBB20261201A", image_hash: "demo-hash-dina-28" });
    expect(Number(p.amount)).toBe(28);
  });

  it("the same slip sent twice -> duplicate and never a second match", async () => {
    const slip = SlipRead.parse(fx("duplicate.json"));
    const first = await matchPayment(db, { shopId: SHOP, customerId: DINA, messageId: DINA_SLIP, ...claim(slip, "demo-hash-dina-28") });
    const again = await matchPayment(db, { shopId: SHOP, customerId: DINA, messageId: DINA_SLIP, ...claim(slip, "demo-hash-dina-28") });
    expect(first.result).toBe("matched");
    expect(again).toMatchObject({ result: "duplicate", order_id: null });
    expect(await count(`select count(*) as n from payments where result = 'duplicate'`)).toBe(1);
    expect(await count(`select count(*) as n from payments where result = 'matched'`)).toBe(1);
  });

  it("seeded wrong-amount slip -> mismatch, order stays unpaid for checking", async () => {
    const slip = SlipRead.parse(fx("wrong.json"));
    const out = await matchPayment(db, { shopId: SHOP, customerId: BEN, messageId: BEN_SLIP, ...claim(slip, "demo-hash-ben-24") });
    expect(out).toMatchObject({ result: "mismatch", order_id: BEN_ORDER, amount: 24, expected: 36 });
    expect(await one(`select pay_status from orders where id = $1`, [BEN_ORDER])).toEqual({ pay_status: "check" });
    expect(await count(`select count(*) as n from payments where result = 'mismatch'`)).toBe(1);
  });

  it("several unpaid orders, none equal -> mismatch flags the closest total, not the newest (#5)", async () => {
    const newer = (await one<{ id: string }>(`
      insert into orders (shop_id, customer_id, status, pay_status, created_at) values ($1, $2, 'open', 'unpaid', now() + interval '1 minute')
      returning id`, [SHOP, BEN]))!.id;
    await db.query(`insert into order_lines (order_id, item_id, qty, unit_price) values ($1, $2, 5, 12)`, [newer, LAPIS]); // RM60
    const out = await matchPayment(db, { shopId: SHOP, customerId: BEN, amount: 30, reference: null, paidOn: today, imageHash: null });
    expect(out).toMatchObject({ result: "mismatch", order_id: BEN_ORDER, expected: 36 });
    expect(await one(`select pay_status from orders where id = $1`, [newer])).toEqual({ pay_status: "unpaid" });
  });

  it("unreadable slip (no amount) -> unmatched; the words never say fake", async () => {
    const out = await matchPayment(db, { shopId: SHOP, customerId: DINA, amount: null, reference: null, paidOn: today, imageHash: "unreadable" });
    expect(out).toMatchObject({ result: "unmatched", order_id: null });
    expect(JSON.stringify(out)).not.toMatch(/fake/i);
  });

  it("a customer with no unpaid order -> unmatched", async () => {
    const out = await matchPayment(db, { shopId: SHOP, customerId: CHLOE, amount: 15, reference: "NEW-REF", paidOn: today, imageHash: "new-hash" });
    expect(out.result).toBe("unmatched");
  });

  it("only matches an order dated within 3 days of the slip", async () => {
    const o = await one<{ id: string }>(`insert into orders (shop_id, customer_id, pickup_at, status, pay_status, created_at)
      values ($1, $2, null, 'open', 'unpaid', now() - interval '10 days') returning id`, [SHOP, CHLOE]);
    await db.query(`insert into order_lines (order_id, item_id, qty, unit_price) values ($1, $2, 1, 15)`, [o!.id, LAPIS]);
    const old = await matchPayment(db, { shopId: SHOP, customerId: CHLOE, amount: 15, reference: "OLD-1", paidOn: today, imageHash: "old" });
    expect(old.result).toBe("unmatched");
    await db.query(`update orders set created_at = now() where id = $1`, [o!.id]);
    const fresh = await matchPayment(db, { shopId: SHOP, customerId: CHLOE, amount: 15, reference: "NEW-1", paidOn: today, imageHash: "fresh" });
    expect(fresh).toMatchObject({ result: "matched", order_id: o!.id, expected: 15 });
  });

  it("readSlip sends the image to the vision model and validates its JSON", async () => {
    vi.mocked(callJson).mockResolvedValueOnce({ amount: 28, reference: "MBB20261201A", paid_on: today, clear: true });
    const read = await readSlip(IMAGE);
    expect(read.amount).toBe(28);
    expect(SlipRead.parse(fx("right.json"))).toMatchObject({ reference: "MBB20261201A", clear: true });
    expect(vi.mocked(callJson).mock.calls[0][2]).toEqual([IMAGE]);
  });
});
