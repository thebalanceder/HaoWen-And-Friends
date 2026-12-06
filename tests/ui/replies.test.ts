// P08 Draft replies + Approve on real Postgres (PGlite + schema.sql + seed.sql).
// Prices and dates in a draft come from the DB when it is shown; approve marks sent, discard marks discarded.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/orders";
import { checkDraft } from "@/lib/orders";
import { draftGrounding } from "@/lib/process";
import { approveDraft, discardDraft, loadDrafts, repriceMentions, waLink } from "@/lib/replies";

const KUIH = "a0000000-0000-4000-8000-000000000001";
const AYU = "a0000000-0000-4000-8000-000000000051";
const SERI_MUKA = "b0000000-0000-4000-8000-000000000001";
const KARIPAP = "b0000000-0000-4000-8000-000000000003";
const DINA = "d0000000-0000-4000-8000-000000000004"; // order: 2 × Kuih lapis RM10 + 1 × Karipap RM8 = RM28
const BEN_ORDER = "f0000000-0000-4000-8000-000000000004"; // 3 × Seri muka, changed from 2
const AINA_ORDER_MSG = "e0000000-0000-4000-8000-000000000005"; // "kak nak 2 kotak seri muka esok ambik pagi, cod ye"
const BEN_CHANGE_MSG = "e0000000-0000-4000-8000-000000000010"; // "eh tukar jadi 3 ye"
const CHLOE_PRICE_Q = "e0000000-0000-4000-8000-000000000013"; // "berapa harga karipap?"
const CHLOE_RAYA_Q = "e0000000-0000-4000-8000-000000000016"; // "kak hari raya nanti buka order tak? ..."
const AINA_THANKS = "e0000000-0000-4000-8000-000000000017"; // "ok kak tq 🙏"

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

/** An outgoing draft answering `replyTo`, as B1's finishMessage writes it. */
async function draft(replyTo: string, text: string, channel = "paste"): Promise<string> {
  const { rows } = await db.query<{ id: string }>(`
    insert into messages (shop_id, customer_id, direction, channel, text, sent_at, status, reply_to)
    select shop_id, customer_id, 'out', $3, $2, now(), 'draft', id from messages where id = $1 returning id`,
    [replyTo, text, channel]);
  return rows[0].id;
}
const shown = async (id: string) => (await loadDrafts(db, KUIH)).find((d) => d.id === id)!;
const row = async (id: string) =>
  (await db.query<{ status: string; text: string }>(`select status, text from messages where id = $1`, [id])).rows[0];

describe("waLink", () => {
  it("builds wa.me with the reply as text", () => {
    expect(waLink("60123456701", "Baik Aina, RM24.00 😊")).toBe(
      `https://wa.me/60123456701?text=${encodeURIComponent("Baik Aina, RM24.00 😊")}`);
  });
  it("turns a local Malaysian number into the international form", () => {
    expect(waLink("012-345 6701", "x")).toBe("https://wa.me/60123456701?text=x");
    expect(waLink("+60 12-345 6701", "x")).toBe("https://wa.me/60123456701?text=x");
  });
  it("no or unusable number: no link", () => {
    expect(waLink(null, "x")).toBeNull();
    expect(waLink("", "x")).toBeNull();
    expect(waLink("12345", "x")).toBeNull();
  });
});

describe("repriceMentions", () => {
  const items = [
    { name: "Karipap", aliases: [], unit: "10 pcs", price: 9 },
    { name: "Lapis", aliases: [], unit: "kotak", price: 5 },
    { name: "Kuih lapis", aliases: [], unit: "kotak", price: 10 },
  ];
  it("replaces a quoted item price with today's price", () => {
    expect(repriceMentions("Ada Karipap (RM8.00) / We have Karipap (RM8.00)", items))
      .toBe("Ada Karipap (RM9.00) / We have Karipap (RM9.00)");
  });
  it("matches whole item names only", () => {
    expect(repriceMentions("Nak tambah Kuih lapis (RM12.00)?", items)).toBe("Nak tambah Kuih lapis (RM10.00)?");
  });
  it("leaves other text alone", () => {
    expect(repriceMentions("Baik kak, RM8 ye", items)).toBe("Baik kak, RM8 ye");
  });
});

describe("loadDrafts: prices and dates filled from the DB", () => {
  it("an order reply gets the order's lines, total and pickup day", async () => {
    const id = await draft(AINA_ORDER_MSG, "Baik Aina, dah catat ye 😊");
    const d = await shown(id);
    expect(d).toMatchObject({ customer: "Aina", phone: "60123456701", simulated: false,
      question: "kak nak 2 kotak seri muka esok ambik pagi, cod ye" });
    const lines = d.text.split("\n");
    expect(lines[0]).toBe("Baik Aina, dah catat ye 😊");
    expect(lines[1]).toBe("2 × Seri muka (kotak) = RM24.00");
    expect(lines[2]).toMatch(/^Jumlah RM24\.00 · Ambil .*10:00/);
  });
  it("a date-only pickup (00:00, e.g. \"cod esok\") shows the day alone, never 12:00 PG (6 Dec test B3)", async () => {
    await db.query(`update orders set pickup_at = '2026-12-07T00:00:00+08:00' where source_message_id = $1`, [AINA_ORDER_MSG]);
    const lines = (await shown(await draft(AINA_ORDER_MSG, "Baik Aina, dah catat ye 😊"))).text.split("\n");
    expect(lines[2]).toMatch(/^Jumlah RM24\.00 · Ambil \S+ 7 Dis$/);
  });

  it("never shows another shop's order, even one made from the replied message (#7)", async () => {
    await db.query(`update orders set shop_id = $1 where source_message_id = $2`, [AYU, AINA_ORDER_MSG]);
    const id = await draft(AINA_ORDER_MSG, "Baik Aina, dah catat ye 😊");
    expect((await shown(id)).text).toBe("Baik Aina, dah catat ye 😊");
  });

  it("a menu price change after the order keeps the order's own price (#206)", async () => {
    const id = await draft(AINA_ORDER_MSG, "Baik Aina 😊");
    await db.query(`update items set price = 13 where id = $1`, [SERI_MUKA]);
    const d = await shown(id);
    expect(d.text).toContain("2 × Seri muka (kotak) = RM24.00");
    expect(d.text).toContain("Jumlah RM24.00");
  });

  it("the price check passes a draft quoting the order's price after a menu change (#206)", async () => {
    await db.query(`update items set price = 9 where id = $1`, [KARIPAP]);
    const g = await draftGrounding(db, KUIH, DINA, new Date());
    expect(checkDraft("Baik Dina, karipap RM8, jumlah RM28", g).reason).toBeNull(); // her order's price
    expect(checkDraft("Karipap RM9 sepek", g).reason).toBeNull(); // today's menu price
    expect(checkDraft("Karipap RM7 sepek", g).reason).toBe("ungrounded_draft");
  });

  it("a change reply shows the order the change was made to", async () => {
    await db.query(`insert into activity_log (shop_id, actor, kind, entity, entity_id) values ($1, 'ai', 'order_changed', 'orders', $2)`,
      [KUIH, BEN_ORDER]);
    const id = await draft(BEN_CHANGE_MSG, "Ok Ben, dah tukar ye");
    expect((await shown(id)).text).toMatch(/^Ok Ben, dah tukar ye\n3 × Seri muka \(kotak\) = RM36\.00\nJumlah RM36\.00 · Ambil /);
  });

  it("a price question gets the asked item's price", async () => {
    await db.query(`update items set price = 9 where id = $1`, [KARIPAP]);
    const id = await draft(CHLOE_PRICE_Q, "Ada kak 😊");
    expect((await shown(id)).text).toBe("Ada kak 😊\nKaripap RM9.00 / 10 pcs");
  });

  it("prices quoted inside the draft follow the DB too", async () => {
    await db.query(`update items set price = 9 where id = $1`, [KARIPAP]);
    const id = await draft(CHLOE_RAYA_Q, "Belum buka lagi. Ada Karipap (RM8.00), nak?");
    expect((await shown(id)).text).toBe("Belum buka lagi. Ada Karipap (RM9.00), nak?");
  });

  it("other replies are left as drafted", async () => {
    const id = await draft(AINA_THANKS, "Sama-sama 😊");
    expect((await shown(id)).text).toBe("Sama-sama 😊");
  });

  it("only this shop's drafts, oldest first; simulator drafts are labelled", async () => {
    const a = await draft(AINA_THANKS, "first");
    const b = await draft(CHLOE_RAYA_Q, "second", "simulator");
    await db.query(`update messages set sent_at = now() + interval '1 minute' where id = $1`, [b]);
    expect((await loadDrafts(db, KUIH)).map((d) => [d.id, d.simulated])).toEqual([[a, false], [b, true]]);
    expect(await loadDrafts(db, AYU)).toEqual([]);
  });
});

describe("approveDraft / discardDraft", () => {
  it("approve marks the draft sent with the text the seller approved, and logs it", async () => {
    const id = await draft(AINA_THANKS, "Sama-sama");
    expect(await approveDraft(db, KUIH, id, "  Sama-sama kak 😊  ")).toEqual({ ok: true });
    expect(await row(id)).toEqual({ status: "sent", text: "Sama-sama kak 😊" });
    const log = (await db.query<{ actor: string; kind: string; before: { text: string }; after: { text: string } }>(
      `select actor, kind, before, after from activity_log where entity_id = $1`, [id])).rows;
    expect(log).toEqual([{ actor: "seller", kind: "reply_sent", before: { status: "draft", text: "Sama-sama" },
      after: { status: "sent", text: "Sama-sama kak 😊" } }]);
    expect(await loadDrafts(db, KUIH)).toEqual([]);
  });

  it("discard marks the draft discarded", async () => {
    const id = await draft(AINA_THANKS, "Sama-sama");
    expect(await discardDraft(db, KUIH, id)).toEqual({ ok: true });
    expect(await row(id)).toEqual({ status: "discarded", text: "Sama-sama" });
    expect(await loadDrafts(db, KUIH)).toEqual([]);
  });

  it("a draft already handled, or another shop's, is not touched", async () => {
    const id = await draft(AINA_THANKS, "Sama-sama");
    await discardDraft(db, KUIH, id);
    expect(await approveDraft(db, KUIH, id, "x")).toEqual({ ok: false, error: "gone" });
    expect(await row(id)).toEqual({ status: "discarded", text: "Sama-sama" });

    const other = await draft(AINA_THANKS, "Sama-sama");
    expect(await approveDraft(db, AYU, other, "x")).toEqual({ ok: false, error: "gone" });
    expect(await discardDraft(db, AYU, other)).toEqual({ ok: false, error: "gone" });
    expect((await row(other)).status).toBe("draft");
  });

  it("an empty reply can't be approved", async () => {
    const id = await draft(AINA_THANKS, "Sama-sama");
    expect(await approveDraft(db, KUIH, id, "   ")).toEqual({ ok: false, error: "empty" });
    expect((await row(id)).status).toBe("draft");
  });

  it("an incoming message can't be approved or discarded", async () => {
    expect(await approveDraft(db, KUIH, AINA_THANKS, "x")).toEqual({ ok: false, error: "gone" });
    expect(await discardDraft(db, KUIH, AINA_THANKS)).toEqual({ ok: false, error: "gone" });
  });
});
