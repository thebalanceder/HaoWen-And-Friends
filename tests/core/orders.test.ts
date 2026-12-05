// Unit tests for the change-target rule and checkDraft in orders.ts, and aiAccuracy on PGlite (schema + seed).
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aiAccuracy, asksOrderStatus, checkDraft, DRAFT_FALLBACK, pickTarget, type OpenOrder } from "@/lib/orders";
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

describe("checkDraft (P28)", () => {
  const ungrounded = { draft: DRAFT_FALLBACK, reason: "ungrounded_draft" };
  it("rejects a price not in the DB", () => expect(checkDraft("RM 1.50 sebiji", { prices: [1.2] })).toEqual(ungrounded));
  const kuih = (price: number) => ({ prices: [], items: [{ names: ["Kuih"], price }] });
  it.each(["Kuih RM 1.20", "Kuih RM1.2", "kuih rm1.20 sebiji", "Kuih: Rm 1.2"])("passes the DB price written as %s", (d) =>
    expect(checkDraft(d, kuih(1.2))).toEqual({ draft: d, reason: null }));
  it("reads rm1 / RM 1,200 / RM28.00 as whole ringgit", () => {
    expect(checkDraft("Kuih rm1 je", kuih(1)).reason).toBeNull();
    expect(checkDraft("Total RM 1,200", { prices: [1200] }).reason).toBeNull();
    expect(checkDraft("jumlah RM28.00", { prices: [8, 28] }).reason).toBeNull();
    expect(checkDraft("Kuih rm1 je", kuih(10)).reason).toBe("ungrounded_draft");
  });
  it.each(["RM 1.20", "rm1.20 sebiji"])("rejects a bare amount with no item or total word: %s", (d) =>
    expect(checkDraft(d, { prices: [1.2], items: [{ names: ["Kuih"], price: 1.2 }] })).toEqual(ungrounded));
  it("every amount must be grounded, not just one", () =>
    expect(checkDraft("Karipap RM8, lapis RM9", { prices: [8, 10] }).reason).toBe("ungrounded_draft"));
  it("dates must be one of the allowed days (ISO or day/month)", () => {
    const allowed = { prices: [], dates: ["2026-12-05 Sabtu/Saturday", "2026-12-06 Ahad/Sunday"] };
    expect(checkDraft("Ambil 2026-12-05 ye", allowed).reason).toBeNull();
    expect(checkDraft("Ambil 6/12 ye", allowed).reason).toBeNull();
    expect(checkDraft("Ambil 2026-12-09 ye", allowed).reason).toBe("ungrounded_draft");
    expect(checkDraft("Ambil 9/12/2026 ye", allowed).reason).toBe("ungrounded_draft");
  });
  it("month words read as the same date as day/month (T20)", () => {
    const allowed = { prices: [], dates: ["2026-12-05 Sabtu/Saturday"] };
    for (const d of ["5/12", "5 Disember", "5 Dis", "5 Dec", "5 december"])
      expect(checkDraft(`Ambil ${d} ye`, allowed).reason).toBeNull();
    for (const d of ["9 Disember", "9 Dis", "9 Dec", "5 Mac", "5 Ogos", "5 Okt", "5 Mei"])
      expect(checkDraft(`Ambil ${d} ye`, allowed).reason).toBe("ungrounded_draft");
    expect(checkDraft("Ambil 5 kotak ye", allowed).reason).toBeNull(); // not a month word
  });
  it("a draft with no amount or date passes", () =>
    expect(checkDraft("Baik kak, dah catat ye 😊", { prices: [] }).reason).toBeNull());
  describe("item-aware prices", () => {
    const menu = { prices: [32], items: [
      { names: ["Karipap", "curry puff"], price: 8 }, { names: ["Kuih lapis", "lapis"], price: 10 }, { names: ["Seri muka", "sm", "kuih seri muka"], price: 12 },
    ] };
    const pandan = { ...menu, prices: [24, 32], items: [...menu.items, { names: ["Seri muka pandan"], price: 15 }] };
    it.each(["Karipap RM8 sepek", "karipap rm 8.00, seri muka RM12 sekotak", "Curry puff RM8 ya",
      "seri muka 2 kotak + karipap 1, jumlah RM32"])("passes the right price on the right item: %s", (d) =>
      expect(checkDraft(d, menu)).toEqual({ draft: d, reason: null }));
    it.each(["Kuih lapis RM8", "Karipap RM12, seri muka RM8", "Seri muka RM 10 sekotak"])("rejects a real price on the wrong item: %s", (d) =>
      expect(checkDraft(d, menu)).toEqual(ungrounded));
    it.each(["Baik kak, harga kuih bahulu ialah RM10 se kotak", "Kuih bahulu? RM12 sekotak", "Bahulu RM8 je"])(
      "rejects an off-menu item with a price: %s", (d) => expect(checkDraft(d, menu)).toEqual(ungrounded));
    it.each([
      "RM12 untuk seri muka pandan", // a name inside a longer name: the longest wins
      "Kuih lapis ada kak, kuih bahulu RM10 sekotak", "Karipap habis kak. Kuih bahulu RM8?", "Karipap RM8. Bahulu pun RM8 je",
      "Karipap RM32 sepek", // an order total on an item is not that item's price
      "Karipap 9 ringgit sepek",
    ])("rejects (review findings): %s", (d) => expect(checkDraft(d, pandan)).toEqual(ungrounded));
    it.each([ // strict whitelist: only "<item> RM<price>" and "Jumlah RM<total>" pass (24 is an order total)
      "RM12 untuk kuih seri muka pandan", "Kuih lapis ada kak! RM10 untuk bahulu", "Lapis ada. Harga RM10 untuk bahulu",
      "RM24 untuk karipap", "Kuih bahulu RM24 sekotak", "Karipap ya kak. RM24 sepek", "Jumlah karipap RM24 sepek",
      "Seri muka pandan RM12", "Karipap 9 ringgit sepek",
      "RM12 untuk seri muka", "Harga RM10 se kotak", "Karipap RM8. RM12 untuk seri muka", // shapes the old rule allowed
      "Seri muka pandan ialah RM12", "Kuih bahulu ialah RM8", "Karipap habis, bahulu ialah RM8", "Karipap ialah adalah RM8",
      "Kek lapis RM10", "Bahulu lapis RM10", "Mini karipap RM8", "bahulu karipap RM8", "Roti sm RM12",
      "Bahulu dan karipap RM8", "Bahulu ni karipap RM8", "Kek se lapis RM10", "Kek-lapis RM10", // off-menu word before a name
    ])("rejects any other shape: %s", (d) => expect(checkDraft(d, pandan)).toEqual(ungrounded));
    it.each(["Karipap RM8 sepek", "Seri muka pandan: RM15", "Jumlah RM24 ya kak", "Seri muka pandan RM15, seri muka RM12",
      "Karipap 8 ringgit sepek", "Karipap RM8, total RM32", "Kuih seri muka (RM12)", "Karipap @ RM8", "Semua = RM24",
      "harga karipap ialah RM8", "Karipap adalah RM8 sepek", "Seri muka pandan: cuma RM15", "Ada kak, karipap RM8", "Harga karipap RM8"])(
      "passes an item price or a stated total: %s", (d) => expect(checkDraft(d, pandan).reason).toBeNull());
    it("passes an item at a price this customer's order holds, after a menu change (#206)", () => {
      const repriced = { prices: [16], items: [{ names: ["Karipap"], price: 9, ordered: [8] }] };
      expect(checkDraft("2 Karipap RM8, jumlah RM16", repriced).reason).toBeNull();
      expect(checkDraft("Karipap RM9 sepek", repriced).reason).toBeNull();
      expect(checkDraft("Karipap RM10 sepek", repriced)).toEqual(ungrounded);
    });
    it("leaves a draft with no price unchanged", () =>
      expect(checkDraft("Kuih bahulu tak ada kak, kami semak dulu ya", menu)).toEqual({ draft: "Kuih bahulu tak ada kak, kami semak dulu ya", reason: null }));
    it("still fails safe on a fraction read as a date", () =>
      expect(checkDraft("Karipap RM8, 1/2 kotak pun boleh", menu)).toEqual(ungrounded));
    it("an alias two items share passes only a price both have", () => {
      const shared = { prices: [], items: [{ names: ["Kuih A", "kuih"], price: 5 }, { names: ["Kuih B", "kuih"], price: 6 }] };
      expect(checkDraft("Kuih RM5", shared)).toEqual(ungrounded);
      expect(checkDraft("Kuih A RM5", shared).reason).toBeNull();
    });
    const shirt = { prices: [], items: [...menu.items, { names: ["Kemeja biru (M)"], price: 25 }] };
    it.each(["Ok sis, nak kemeja biru (M) RM25 ya", "Boleh kak, ambil karipap RM8", "Tambah 1 karipap RM8",
      "Ok sis, Ayu kira 3 helai Kemeja biru (M) RM25"])("passes a name after a filler word or a quantity: %s", (d) =>
      expect(checkDraft(d, shirt).reason).toBeNull());
    it.each(["3 helai Kemeja biru (M) RM75", "2 bahulu karipap RM8", "2 kotak kek lapis RM10"])(
      "a quantity still needs the unit price and a menu name: %s", (d) => expect(checkDraft(d, shirt)).toEqual(ungrounded));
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
