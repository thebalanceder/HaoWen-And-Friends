// Unit tests for the change-target rule in orders.ts, and aiAccuracy on PGlite (schema + seed).
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aiAccuracy, asksOrderStatus, pickTarget, type OpenOrder } from "@/lib/orders";
import { logActivity } from "@/lib/undo";

const live = { status: "open", pay_status: "unpaid" };
const A: OpenOrder = { id: "a", day: "2026-12-05", lines: [{ item_id: "kuih", qty: 2 }], ...live };
const B: OpenOrder = { id: "b", day: "2026-12-06", lines: [{ item_id: "karipap", qty: 1 }], ...live };

describe("asksOrderStatus", () => {
  it.each(["Kak, order saya dah siap?", "order sy bila siap ye?", "where is my order?", "pesanan saya siap ke?"])(
    "own order: %s", (t) => expect(asksOrderStatus(t)).toBe(true));
  it.each(["Nak order, ada kuih apa hari ni?", "Boleh order kuih lapis? Berapa harga?", "Macam mana nak buat tempahan?",
    "Bila boleh ambil kalau order sekarang?", "ada kuih apa hari ni?"])(
    "not own order: %s", (t) => expect(asksOrderStatus(t)).toBe(false));
});

describe("pickTarget", () => {
  it("wrong day but the item is in only one order -> that order (#46)", () => {
    expect(pickTarget([A, B], { itemId: "kuih", day: "2026-12-07" })).toEqual({ id: "a" });
  });

  it("wrong day and the item is in several orders -> still ambiguous", () => {
    const B2 = { ...B, lines: [{ item_id: "kuih", qty: 1 }] };
    expect(pickTarget([A, B2], { itemId: "kuih", day: "2026-12-07" })).toEqual({ candidates: ["a", "b"] });
  });

  it("item + day both match one order -> it", () => {
    expect(pickTarget([A, B], { itemId: "karipap", day: "2026-12-06" })).toEqual({ id: "b" });
  });
});

describe("aiAccuracy (P31)", () => {
  const KUIH = "a0000000-0000-4000-8000-000000000001"; // seed shop: the "other shop" here
  const AINA_ORDER = "f0000000-0000-4000-8000-000000000002";
  let db: PGlite;
  const id = async (sql: string, p: unknown[] = []) => (await db.query<{ id: string }>(sql, p)).rows[0].id;
  // what the inbox relabel action writes (src/app/(app)/inbox/inbox.ts)
  const relabel = async (shopId: string, messageId: string, label: string) => {
    await db.query(`update messages set label = $2, label_by = 'seller' where id = $1`, [messageId, label]);
    return logActivity(db, { shopId, actor: "seller", kind: "label_changed", entity: "messages", entityId: messageId,
      before: { label: "order" }, after: { label } });
  };
  const fix = (shopId: string, orderId: string, kind = "order_changed") =>
    logActivity(db, { shopId, actor: "seller", kind, entity: "orders", entityId: orderId, before: null, after: null });

  beforeEach(async () => {
    db = new PGlite();
    await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
      create schema auth; create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;`);
    await db.exec(readFileSync("supabase/schema.sql", "utf8"));
    await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  }, 60_000);
  afterEach(async () => { await db?.close(); });

  it("counts AI labels, seller relabels and seller fixes on AI orders, for this shop only", async () => {
    const shop = await id(`insert into shops (name, business_type) values ('P31', 'made_to_order') returning id`);
    const cust = await id(`insert into customers (shop_id, display_name, channel) values ($1, 'C', 'paste') returning id`, [shop]);
    const msg = (channel = "paste") => id(`
      insert into messages (shop_id, customer_id, direction, channel, text, sent_at, label, label_by, ai_json, status)
      values ($1, $2, 'in', $3, 'nak 2 kotak', now(), 'order', 'ai', '{"ai":{"label":"order"}}', 'processed') returning id`,
      [shop, cust, channel]);
    const msgs = [];
    for (let i = 0; i < 10; i++) msgs.push(await msg());
    await msg("simulator"); // never counted

    await relabel(shop, msgs[0], "question");
    await relabel(shop, msgs[0], "other"); // relabelled twice: still one message
    const undone = await relabel(shop, msgs[9], "question");
    await logActivity(db, { shopId: shop, actor: "seller", kind: "undo", entity: "messages", entityId: msgs[9],
      before: null, after: null, undoes: undone }); // undone relabel: not counted
    const order = await id(`insert into orders (shop_id, customer_id, source_message_id) values ($1, $2, $3) returning id`, [shop, cust, msgs[1]]);
    await logActivity(db, { shopId: shop, actor: "ai", kind: "order_created", entity: "orders", entityId: order, before: null, after: null });
    await fix(shop, order);
    await fix(shop, order); // a second fix on the same order is still one fixed order
    const aiOrder = async (msgId: string) => {
      const o = await id(`insert into orders (shop_id, customer_id, source_message_id) values ($1, $2, $3) returning id`, [shop, cust, msgId]);
      await logActivity(db, { shopId: shop, actor: "ai", kind: "order_created", entity: "orders", entityId: o, before: null, after: null });
      return o;
    };
    await fix(shop, await aiOrder(msgs[2]), "order_cancelled"); // seller cancel counts
    const cancelUndone = await fix(shop, await aiOrder(msgs[3]), "order_cancelled");
    await logActivity(db, { shopId: shop, actor: "seller", kind: "undo", entity: "orders", entityId: null,
      before: null, after: null, undoes: cancelUndone }); // undone cancel: not counted

    // other shop's relabel and fix must not leak in
    const other = await id(`select id from messages where shop_id = $1 and direction = 'in' limit 1`, [KUIH]);
    await relabel(KUIH, other, "other");
    await logActivity(db, { shopId: KUIH, actor: "ai", kind: "order_created", entity: "orders", entityId: AINA_ORDER, before: null, after: null });
    await fix(KUIH, AINA_ORDER);

    expect(await aiAccuracy(db, shop)).toEqual({ labelled: 10, relabelled: 1, fixed_orders: 2 });
  });
});
