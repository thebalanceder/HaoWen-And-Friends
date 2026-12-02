// stockForecast against the real seed (PGlite + schema.sql + seed.sql). Hand-worked numbers:
// every seed order was created "now" (inside the 14-day window) and picks up tomorrow (inside `days`),
// so sold = booked = the non-cancelled order lines, and avg_daily = sold / 14.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { salesForecast, stockForecast, type StockRow } from "../../src/lib/forecast";

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
`;
const KAK_ANI = "a0000000-0000-4000-8000-000000000001";
const AYU = "a0000000-0000-4000-8000-000000000051";

let db: PGlite;
const byName = (rows: StockRow[]) => Object.fromEntries(rows.map((r) => [r.name, r]));

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync("supabase/schema.sql", "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
}, 60_000);
afterAll(() => db?.close());

describe("stockForecast — Bundle Ayu (sell from stock)", () => {
  it("per item: avg out, booked, days left, restock", async () => {
    const f = byName(await stockForecast(db, AYU));
    expect(Object.keys(f).sort()).toEqual([
      "Kemeja biru (M)", "Kemeja putih (L)", "Seluar jeans", "Seluar slack kelabu", "Tudung bawal krim", "Tudung sarung hitam",
    ]);
    // Farah kemeja biru 1: stock 1 left (net of reservation) / (1/14 a day) = 14 days
    expect(f["Kemeja biru (M)"]).toMatchObject({ kind: "item", booked: 1, on_hand: 1, days_left: 14, restock: 0 });
    expect(f["Kemeja biru (M)"].avg_daily).toBeCloseTo(1 / 14, 3);
    expect(f["Tudung sarung hitam"]).toMatchObject({ booked: 1, on_hand: 4, days_left: 56, restock: 0 });
    expect(f["Seluar slack kelabu"]).toMatchObject({ booked: 1, on_hand: 2, days_left: 28, restock: 0 });
  });

  it("no sales → no run-out date (cancelled Hana bawal does not count)", async () => {
    const f = byName(await stockForecast(db, AYU));
    expect(f["Tudung bawal krim"]).toMatchObject({ avg_daily: 0, booked: 0, days_left: null, restock: 0 });
    expect(f["Seluar jeans"]).toMatchObject({ avg_daily: 0, days_left: null, restock: 0 });
  });

  it("restock covers the horizon + low_stock_at", async () => {
    // 21 days × 1/14 = 1.5, minus 1 booked = 0.5 unbooked + low_stock_at 1 − 1 on hand → ceil 0.5 = 1
    const f = byName(await stockForecast(db, AYU, 21));
    expect(f["Kemeja biru (M)"].restock).toBe(1);
  });
});

describe("stockForecast — Kuih Kak Ani (made to order, ingredients via recipes)", () => {
  it("per ingredient: booked use, pantry left, days left, whole buy units to restock", async () => {
    const f = byName(await stockForecast(db, KAK_ANI));
    expect(Object.values(f).every((r) => r.kind === "ingredient")).toBe(true);
    // seri muka 5 (Aina 2 + Ben 3), lapis 2, karipap 1 (Aina's cancelled karipap 2 left out)
    // santan: 5×0.25 + 2×0.2 = 1.65 tin booked, pantry 1 → short, buy 1 tin
    expect(f["Santan"]).toMatchObject({ unit: "tin", booked: 1.65, on_hand: -0.65, days_left: 0, restock: 1 });
    expect(f["Santan"].avg_daily).toBeCloseTo(1.65 / 14, 3);
    expect(f["Telur"]).toMatchObject({ booked: 5, on_hand: -2, days_left: 0, restock: 2 });
    expect(f["Pandan"]).toMatchObject({ booked: 0.5, days_left: 0, restock: 1 });
    expect(f["Kentang"]).toMatchObject({ booked: 0.3, days_left: 0, restock: 1 });
    // tepung beras 0.75 + 0.24 = 0.99 of 1 kg → 0.01 left / (0.99/14) ≈ 0.1 day, nothing to buy
    expect(f["Tepung beras"]).toMatchObject({ booked: 0.99, on_hand: 0.01, days_left: 0.1, restock: 0 });
    // gula 0.2 used, 0.8 left / (0.2/14) = 56 days
    expect(f["Gula"]).toMatchObject({ booked: 0.2, on_hand: 0.8, days_left: 56, restock: 0 });
    expect(f["Tepung gandum"]).toMatchObject({ on_hand: 0.3, days_left: 21, restock: 0 });
    expect(f["Minyak"]).toMatchObject({ on_hand: 0.95, days_left: 266, restock: 0 });
  });
});

describe("salesForecast — seed (no history yet)", () => {
  it("< 1 week of history → booked revenue only, estimate: false", async () => {
    const f = await salesForecast(db, KAK_ANI);
    expect(f.estimate).toBe(false);
    expect(f.days).toHaveLength(7);
    expect(f.days.every((d) => d.walk_in === 0)).toBe(true);
    // tomorrow: lapis 2×10 + karipap 8 + seri muka (2+3)×12 = 88; cancelled karipap left out
    // cost (recipe): 2×1.50 + 2.20 + 5×2.15 = 15.95
    expect(f.days[1]).toMatchObject({ booked: 88, walk_in: 0, revenue: 88, cost: 15.95, profit: 72.05 });
    expect(f.days[0]).toMatchObject({ booked: 0, revenue: 0, profit: 0 });
  });

  it("sell-from-stock shop uses buy-in cost", async () => {
    const f = await salesForecast(db, AYU, 3);
    expect(f.days).toHaveLength(3);
    // kemeja 25 + sarung 18 + slack 30 = 73; cost 10 + 6 + 12 = 28; Hana's cancelled bawal left out
    expect(f.days[1]).toMatchObject({ booked: 73, revenue: 73, cost: 28, profit: 45 });
  });
});

describe("salesForecast — with history", () => {
  it("walk-in = same-weekday 4-week average above what is booked; profit at the historic margin", async () => {
    const lapis = "b0000000-0000-4000-8000-000000000002";
    const DINA = "d0000000-0000-4000-8000-000000000004";
    const day = (n: number) => `(((now() at time zone 'Asia/Kuala_Lumpur')::date + ${n}) + time '10:00') at time zone 'Asia/Kuala_Lumpur'`;
    await db.exec(`
      insert into orders (id, shop_id, customer_id, status, pickup_at) values
        ('f0000000-0000-4000-8000-000000000096', '${KAK_ANI}', '${DINA}', 'done', ${day(-6)}),
        ('f0000000-0000-4000-8000-000000000097', '${KAK_ANI}', '${DINA}', 'done', ${day(-27)});
      insert into order_lines (order_id, item_id, qty, unit_price) values
        ('f0000000-0000-4000-8000-000000000096', '${lapis}', 40, 10),
        ('f0000000-0000-4000-8000-000000000097', '${lapis}', 8, 10);`);
    const f = await salesForecast(db, KAK_ANI);
    expect(f.estimate).toBe(true);
    // tomorrow's weekday: days -6 (400) and -27 (80) of 4 weeks → avg 120; 88 booked → 32 walk-in
    // lapis margin (10 − 1.50) / 10 = 0.85 → walk-in profit 27.20; total 72.05 + 27.20
    expect(f.days[1]).toMatchObject({ booked: 88, walk_in: 32, revenue: 120, profit: 99.25 });
    expect(f.days[2]).toMatchObject({ walk_in: 0, revenue: 0 }); // no sales on that weekday
  });
});

describe("stockForecast — windows", () => {
  it("sales count done orders from the last 14 days only; done orders are not booked", async () => {
    const jeans = "b0000000-0000-4000-8000-000000000056";
    const HANA = "d0000000-0000-4000-8000-000000000053";
    await db.exec(`
      insert into orders (id, shop_id, customer_id, status, created_at, pickup_at) values
        ('f0000000-0000-4000-8000-000000000098', '${AYU}', '${HANA}', 'done', now() - interval '3 days', now() - interval '2 days'),
        ('f0000000-0000-4000-8000-000000000099', '${AYU}', '${HANA}', 'done', now() - interval '20 days', now() - interval '19 days');
      insert into order_lines (order_id, item_id, qty, unit_price) values
        ('f0000000-0000-4000-8000-000000000098', '${jeans}', 7, 35),
        ('f0000000-0000-4000-8000-000000000099', '${jeans}', 50, 35);`);
    const f = byName(await stockForecast(db, AYU));
    // 7 sold in 14 days = 0.5/day, 5 on hand → 10 days; 7 days × 0.5 + 1 low − 5 → 0
    expect(f["Seluar jeans"]).toMatchObject({ avg_daily: 0.5, booked: 0, on_hand: 5, days_left: 10, restock: 0 });
  });
});
