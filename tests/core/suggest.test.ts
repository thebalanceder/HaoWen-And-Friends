// P24 suggest another item: suggestItems on the seed (PGlite + schema.sql + seed.sql) and the drafts that use it (ILMU mocked).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callJson } from "@/lib/ilmu";
import { processMessage } from "@/lib/process";
import { ProcessResult } from "@/lib/schemas";
import { suggestItems } from "@/lib/suggest";

vi.mock("@/lib/ilmu", async (orig) => ({ ...(await orig<typeof import("@/lib/ilmu")>()), callJson: vi.fn() }));

const KUIH = "a0000000-0000-4000-8000-000000000001";
const AYU = "a0000000-0000-4000-8000-000000000051";
const GINA = "d0000000-0000-4000-8000-000000000052"; // bought tudung sarung hitam + slack kelabu
const NOBODY = "d0000000-0000-4000-8000-000000000099"; // no orders
const item = (nn: string) => `b0000000-0000-4000-8000-0000000000${nn}`;
const [KEMEJA_BIRU, KEMEJA_PUTIH, BAWAL, SARUNG, SLACK, JEANS] = ["51", "52", "53", "54", "55", "56"].map(item);
const SAT = "2027-01-09T10:00:00+08:00";
const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;
const base = JSON.parse(readFileSync(join(__dirname, "../fixtures/ilmu", "new-order.json"), "utf8"));

let db: PGlite;
const ids = (s: { id: string }[]) => s.map((x) => x.id);
async function send(shop: string, sender: string, lines: { item: string; qty: number }[], pickup: string | null = SAT) {
  vi.mocked(callJson).mockResolvedValueOnce({ ...base.ai, lines, pickup });
  const r = ProcessResult.parse(await processMessage(shop, { ...base.message, sender, text: `nak ${lines.map((l) => l.item).join(", ")}` }, db));
  const d = (await db.query<{ text: string; status: string }>(`select text, status from messages where reply_to = $1`, [r.message_id])).rows[0];
  return { r, d };
}

beforeEach(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync("supabase/schema.sql", "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
}, 60_000);
afterEach(async () => {
  vi.mocked(callJson).mockReset();
  await db?.close();
});

describe("suggestItems", () => {
  it("out of stock item -> an in-stock item this customer bought before, first", async () => {
    await db.query(`update items set stock_qty = 0 where id = $1`, [SARUNG]);
    const s = await suggestItems(db, AYU, GINA, [SARUNG]);
    expect(ids(s)[0]).toBe(SLACK);
    expect(s.length).toBeLessThanOrEqual(2);
    expect(s[0]).toMatchObject({ name: "Seluar slack kelabu", price: 30 }); // price from the DB
  });

  it("never suggests an excluded, inactive, out-of-stock or full item", async () => {
    await db.query(`update items set active = false where id = $1`, [JEANS]);
    await db.query(`update items set stock_qty = 0 where id = any($1::uuid[])`, [[KEMEJA_PUTIH, BAWAL]]);
    const s = ids(await suggestItems(db, AYU, GINA, [SLACK, SARUNG]));
    expect(s).toEqual([KEMEJA_BIRU]);

    await send(KUIH, "Zed", [{ item: "seri muka", qty: 60 }]); // seri muka full on SAT
    const k = ids(await suggestItems(db, KUIH, NOBODY, [], SAT));
    expect(k).not.toContain(item("01"));
    expect(k).toHaveLength(2);
  });

  it("new customer -> the shop's best seller this week", async () => {
    await db.query(`update order_lines set qty = 2 where item_id = $1`, [SLACK]);
    expect(ids(await suggestItems(db, AYU, NOBODY, []))[0]).toBe(SLACK);
  });
});

describe("drafts that offer a suggestion", () => {
  it("sorry-full draft names an alternative", async () => {
    await send(KUIH, "Zed", [{ item: "seri muka", qty: 60 }]);
    const { d } = await send(KUIH, "Yan", [{ item: "seri muka", qty: 1 }]);
    expect(d.status).toBe("draft");
    expect(d.text).toMatch(/penuh/);
    expect(d.text).toMatch(/(Kuih lapis|Karipap) \(RM\d+\.\d\d\)/);
  });

  it("not enough stock -> a draft (never sent) offering what she bought before", async () => {
    const { r, d } = await send(AYU, "Gina", [{ item: "kemeja biru", qty: 2 }]);
    expect(r).toMatchObject({ status: "needs_review", review_reason: "not_enough_stock" });
    expect(d.status).toBe("draft");
    expect(d.text).toMatch(/Kemeja biru \(M\)/);
    expect(d.text).toMatch(/Tudung sarung hitam|Seluar slack kelabu/);
  });

  it("unknown item -> a draft offering what the shop has", async () => {
    const { r, d } = await send(AYU, "Zed", [{ item: "baju kurung", qty: 1 }]);
    expect(r).toMatchObject({ status: "needs_review", review_reason: "unknown_item" });
    expect(d.text).toMatch(/baju kurung/);
    expect(d.text).toMatch(/RM\d+\.\d\d/);
  });

  it("repeat customer's new order adds one 'nak tambah' line, never an item she already has (U2); a new customer's does not", async () => {
    const { d } = await send(AYU, "Gina", [{ item: "jeans", qty: 1 }]); // Gina's open order: tudung sarung + slack
    expect(d.text.startsWith(base.ai.draft)).toBe(true);
    expect(d.text).toMatch(/\nNak tambah .+ \(RM\d+\.\d\d\)\?$/);
    expect(d.text).not.toMatch(/Tudung sarung hitam|Seluar slack kelabu|Jeans|\/ Add/);
    expect((await send(AYU, "Zed", [{ item: "jeans", qty: 1 }])).d.text).toBe(base.ai.draft);
  });
});
