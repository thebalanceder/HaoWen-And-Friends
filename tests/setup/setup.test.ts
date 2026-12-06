// P12 Setup by chatting + Settings: unit + PGlite integration tests.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildPlan, type PlanData } from "@/lib/plan";
import { AiInvalid, AiPaused } from "@/lib/ilmu";
import type { ShopConfig } from "@/lib/schemas";
import {
  emptyDraft,
  isDraftReady,
  loadShopConfig,
  mergeDraft,
  nextSetupStep,
  runSetupTurn,
  saveShopConfig,
  toShopConfig,
  type SetupAiOutput,
} from "@/lib/setup";

const OWNER_A = "11111111-1111-4111-8111-111111111111";
const OWNER_B = "22222222-2222-4222-8222-222222222222";

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
`;

describe("setup draft merging and readiness", () => {
  it("merges new items, ingredients and tone examples without dropping earlier fields", () => {
    const step1 = mergeDraft(emptyDraft("ms"), {
      name: "Kuih Mak Cik",
      business_type: "made_to_order",
      items: [
        {
          name: "Seri Muka",
          aliases: ["sm"],
          unit: "kotak",
          price: 25,
          unit_cost: null,
          stock_qty: null,
          low_stock_at: null,
          daily_capacity: 20,
          recipe: [{ ingredient: "Santan", qty_per_unit: 0.5 }],
        },
      ],
      ingredients: [{ name: "Santan", buy_unit: "tin", cost_per_buy_unit: 4.5, in_pantry: 2 }],
    });

    const step2 = mergeDraft(step1, {
      items: [
        {
          name: "seri muka",
          aliases: ["kuih seri muka"],
          unit: "kotak",
          price: 28,
          unit_cost: null,
          stock_qty: null,
          low_stock_at: null,
          daily_capacity: 20,
          recipe: [{ ingredient: "Santan", qty_per_unit: 0.5 }],
        },
        {
          name: "Kuih Lapis",
          aliases: ["lapis"],
          unit: "kotak",
          price: 22,
          unit_cost: null,
          stock_qty: null,
          low_stock_at: null,
          daily_capacity: null,
          recipe: [],
        },
      ],
      tone_examples: ["Boleh sis, siap esok pagi ya!", "Terima kasih oder kak!"],
    });

    expect(step2.name).toBe("Kuih Mak Cik");
    expect(step2.business_type).toBe("made_to_order");
    expect(step2.items).toHaveLength(2);
    const sm = step2.items.find((i) => i.name.toLowerCase() === "seri muka")!;
    expect(sm.price).toBe(28);
    expect(sm.aliases).toEqual(expect.arrayContaining(["sm", "kuih seri muka"]));
    expect(step2.ingredients).toHaveLength(1);
    expect(step2.tone_examples).toEqual(["Boleh sis, siap esok pagi ya!", "Terima kasih oder kak!"]);
    expect(isDraftReady(step2)).toBe(true);
    expect(toShopConfig(step2).name).toBe("Kuih Mak Cik");
  });

  it("is not ready until name, business_type, and at least 1 item are present", () => {
    expect(isDraftReady(emptyDraft("en"))).toBe(false);
    expect(isDraftReady(mergeDraft(emptyDraft("en"), { name: "Cake House", business_type: "made_to_order" }))).toBe(false);
  });
});

describe("runSetupTurn (pure, writes nothing to DB)", () => {
  it("extracts items from a price-list photo and returns quick replies", async () => {
    let seenImages: string[] = [];
    const fakeCall = async (_prompt: string, _schema: unknown, images: string[] = []): Promise<SetupAiOutput> => {
      seenImages = images;
      return {
        reply: "Saya jumpa 2 item daripada senarai harga. Ini kedai buat ikut tempahan atau jual stok sedia ada?",
        draft: {
          name: "Dapur Kak Lin",
          business_type: null,
          language: "ms",
          tone_examples: [],
          facts: [],
          unanswered_hours: 3,
          lead_time_days: 1,
          telegram_enabled: false,
          items: [
            {
              name: "Karipap Pusing",
              aliases: ["karipap"],
              unit: "pek",
              price: 12,
              unit_cost: null,
              stock_qty: null,
              low_stock_at: null,
              daily_capacity: null,
              recipe: [],
            },
            {
              name: "Donut Gebu",
              aliases: ["donut"],
              unit: "pek",
              price: 10,
              unit_cost: null,
              stock_qty: null,
              low_stock_at: null,
              daily_capacity: null,
              recipe: [],
            },
          ],
          ingredients: [],
        },
        quick_replies: ["Buat ikut tempahan", "Jual stok sedia ada"],
        ready: false,
      };
    };

    const res = await runSetupTurn(
      {
        message: "Ini menu saya",
        image: "data:image/png;base64,iVBORw0KGgo=",
        draft: emptyDraft("ms"),
        transcript: [],
      },
      { call: fakeCall as any },
    );

    expect(seenImages).toEqual(["data:image/png;base64,iVBORw0KGgo="]);
    expect(res.draft.name).toBe("Dapur Kak Lin");
    expect(res.draft.items.map((i) => i.name)).toEqual(["Karipap Pusing", "Donut Gebu"]);
    expect(res.quick_replies).toContain("Buat ikut tempahan");
  });

  it("keeps the existing draft if ILMU returns invalid JSON", async () => {
    const existing = mergeDraft(emptyDraft("en"), { name: "Bundle Zack", business_type: "sell_from_stock" });
    const res = await runSetupTurn(
      { message: "hello", draft: existing, transcript: [] },
      {
        call: (async () => {
          throw new AiInvalid("not json");
        }) as any,
      },
    );
    expect(res.draft.name).toBe("Bundle Zack");
    expect(res.reply.length).toBeGreaterThan(0);
  });

  it("run 7: keeps EN, asks the next missing field itself, and fills answers the AI left out", async () => {
    // an AI that answers in BM, sets language ms and extracts nothing
    const lazy = (async () => ({
      reply: "Baik.",
      draft: { ...emptyDraft("ms"), name: "" },
      quick_replies: ["Ya, siapkan"],
      ready: false,
    })) as any;
    let draft = emptyDraft("en");
    let asked: any[] = [];
    const turn = async (message: string) => {
      const r = await runSetupTurn({ message, draft, transcript: [], asked }, { call: lazy });
      draft = r.draft;
      asked = r.asked;
      return r;
    };

    let r = await turn("Dapur Tee Test");
    expect(draft.name).toBe("Dapur Tee Test");
    expect(draft.language).toBe("en");
    expect(r.reply).toContain("make to order");
    expect(r.quick_replies).toEqual(["Made to order", "Sell from stock"]);

    r = await turn("Made to order");
    expect(draft.business_type).toBe("made_to_order");
    expect(r.reply).toContain("What do you sell?");

    draft = mergeDraft(draft, { items: [{ name: "Karipap", aliases: [], unit: "box", price: 8, unit_cost: 3, stock_qty: null, low_stock_at: null, daily_capacity: 20, recipe: [] }] });
    expect(nextSetupStep(draft, asked)).toBe("lead_time");
    r = await turn("2 days");
    expect(draft.lead_time_days).toBe(2);
    expect(r.reply).toContain("WhatsApp");

    r = await turn("Boleh kak, nanti saya hantar" + String.fromCharCode(10) + "Ok siap esok ya");
    expect(draft.tone_examples).toEqual(["Boleh kak, nanti saya hantar", "Ok siap esok ya"]);
    expect(r.reply).toContain("WhatsApp"); // still asks until 3 samples or Skip
    r = await turn("Skip");
    expect(draft.tone_examples).toHaveLength(2);
    expect(r.reply).toContain("Save shop");
    expect(r.ready).toBe(true);
  });

  it("rethrows AiPaused (rate_limit and no_credit) so the route can return 503 or 402", async () => {
    await expect(
      runSetupTurn(
        { message: "hi", draft: emptyDraft("ms"), transcript: [] },
        {
          call: (async () => {
            throw new AiPaused("rate_limit");
          }) as any,
        },
      ),
    ).rejects.toMatchObject({ name: "AiPaused", reason: "rate_limit" });

    await expect(
      runSetupTurn(
        { message: "hi", draft: emptyDraft("en"), transcript: [] },
        {
          call: (async () => {
            throw new AiPaused("no_credit");
          }) as any,
        },
      ),
    ).rejects.toMatchObject({ name: "AiPaused", reason: "no_credit" });
  });
});

describe("saveShopConfig + loadShopConfig + plan reflection (PGlite)", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_STUB);
    await db.exec(readFileSync("supabase/schema.sql", "utf8"));
  }, 60_000);

  afterAll(() => db?.close());

  const loadPlanData = async (shopId: string): Promise<PlanData> => {
    const shop = (await db.query(`select business_type, lead_time_days from shops where id = $1`, [shopId])).rows[0] as any;
    const items = (await db.query(`select id, name, unit, unit_cost, stock_qty, low_stock_at, active from items where shop_id = $1`, [shopId])).rows as any[];
    const ingredients = (await db.query(`select id, name, buy_unit, cost_per_buy_unit, in_pantry from ingredients where shop_id = $1`, [shopId])).rows as any[];
    const recipe_lines = items.length
      ? ((await db.query(`select item_id, ingredient_id, qty_per_unit from recipe_lines where item_id = any($1::uuid[])`, [items.map((i) => i.id)])).rows as any[])
      : [];
    const ordersRaw = (await db.query(`select id, status, pay_status, pickup_at from orders where shop_id = $1 and status <> 'cancelled'`, [shopId])).rows as any[];
    const orders = [];
    for (const o of ordersRaw) {
      const lines = (await db.query(`select item_id, qty, unit_price from order_lines where order_id = $1`, [o.id])).rows as any[];
      orders.push({ ...o, order_lines: lines });
    }
    return { shop, items, ingredients, recipe_lines, orders };
  };

  it("saves a new shop from setup chat, records setup_sessions + activity_log, and round-trips", async () => {
    const config: ShopConfig = {
      name: "Kuih Kak Ani",
      business_type: "made_to_order",
      language: "ms",
      tone_examples: ["Boleh kak, siap esok!", "Terima kasih ya", "Nanti saya hantar lokasi"],
      facts: ["Halal, home kitchen"],
      unanswered_hours: 3,
      lead_time_days: 1,
      telegram_enabled: false,
      items: [
        {
          name: "Seri Muka",
          aliases: ["sm", "seri muka"],
          unit: "kotak",
          price: 25,
          unit_cost: null,
          stock_qty: null,
          low_stock_at: null,
          daily_capacity: 30,
          recipe: [{ ingredient: "Santan", qty_per_unit: 0.5 }],
        },
      ],
      ingredients: [{ name: "Santan", buy_unit: "tin", cost_per_buy_unit: 5, in_pantry: 0 }],
    };

    const saved = await saveShopConfig(db, OWNER_A, config, {
      transcript: [
        { role: "user", text: "Saya jual Seri Muka RM25 sekotak" },
        { role: "assistant", text: "Baik! Ada bahan utama?" },
      ],
    });

    expect(saved.shopId).toMatch(/^[0-9a-f-]{36}$/);
    const loaded = await loadShopConfig(db, OWNER_A, saved.shopId);
    expect(loaded).not.toBeNull();
    expect(loaded!.name).toBe("Kuih Kak Ani");
    expect(loaded!.tone_examples).toHaveLength(3);
    expect(loaded!.items[0].recipe).toEqual([{ ingredient: "Santan", qty_per_unit: 0.5 }]);
    expect(loaded!.ingredients[0].cost_per_buy_unit).toBe(5);
    expect(loaded!.facts).toEqual(["Halal, home kitchen"]);
    await saveShopConfig(db, OWNER_A, { ...config, facts: ["Pickup: Taman Melati LRT"] }, { shopId: saved.shopId });
    expect((await loadShopConfig(db, OWNER_A, saved.shopId))!.facts).toEqual(["Pickup: Taman Melati LRT"]);

    const sessions = await db.query(`select shop_id, saved_at from setup_sessions where shop_id = $1`, [saved.shopId]);
    expect(sessions.rows).toHaveLength(1);
    expect((sessions.rows[0] as any).saved_at).toBeTruthy();

    const logs = await db.query(`select kind from activity_log where shop_id = $1`, [saved.shopId]);
    expect(logs.rows.map((r: any) => r.kind)).toContain("settings_saved");

    // Another user cannot load or overwrite OWNER_A's shop
    expect(await loadShopConfig(db, OWNER_B, saved.shopId)).toBeNull();
    await expect(saveShopConfig(db, OWNER_B, config, { shopId: saved.shopId })).rejects.toThrow(/not found/i);
  });

  it("Settings edits immediately show in Tonight's plan (made_to_order & sell_from_stock)", async () => {
    const base: ShopConfig = {
      name: "Dapur Plan Test",
      business_type: "made_to_order",
      language: "ms",
      tone_examples: [],
      facts: [],
      unanswered_hours: 3,
      lead_time_days: 1,
      telegram_enabled: false,
      items: [
        {
          name: "Kuih Talam",
          aliases: ["talam"],
          unit: "kotak",
          price: 20,
          unit_cost: null,
          stock_qty: null,
          low_stock_at: null,
          daily_capacity: null,
          recipe: [{ ingredient: "Tepung", qty_per_unit: 1 }],
        },
      ],
      ingredients: [{ name: "Tepung", buy_unit: "kg", cost_per_buy_unit: 4, in_pantry: 0 }],
    };

    const { shopId } = await saveShopConfig(db, OWNER_A, base);
    const itemId = (await db.query<{ id: string }>(`select id from items where shop_id = $1`, [shopId])).rows[0].id;
    const custId = (
      await db.query<{ id: string }>(
        `insert into customers (shop_id, display_name, channel) values ($1, 'Siti', 'paste') returning id`,
        [shopId],
      )
    ).rows[0].id;
    const orderId = (
      await db.query<{ id: string }>(
        `insert into orders (shop_id, customer_id, pickup_at, status) values ($1, $2, '2026-12-03T10:00:00+08:00', 'open') returning id`,
        [shopId, custId],
      )
    ).rows[0].id;
    await db.query(`insert into order_lines (order_id, item_id, qty, unit_price) values ($1, $2, 3, 20)`, [orderId, itemId]);

    const beforePlan = buildPlan(await loadPlanData(shopId), "2026-12-03");
    expect(beforePlan.shopping).toEqual([expect.objectContaining({ name: "Tepung", need: 3, cost: 12 })]);
    expect(beforePlan.cost).toBe(12);
    expect(beforePlan.profit).toBe(48);

    // Edit via Settings: pantry now has 2 kg and cost per kg increased to RM6
    const updated: ShopConfig = {
      ...base,
      ingredients: [{ name: "Tepung", buy_unit: "kg", cost_per_buy_unit: 6, in_pantry: 2 }],
    };
    await saveShopConfig(db, OWNER_A, updated, { shopId });

    const afterPlan = buildPlan(await loadPlanData(shopId), "2026-12-03");
    expect(afterPlan.shopping).toEqual([expect.objectContaining({ name: "Tepung", need: 1, cost: 6 })]);
    expect(afterPlan.cost).toBe(18); // 3 * RM6
    expect(afterPlan.profit).toBe(42); // RM60 - RM18

    // Switch to sell_from_stock with low stock and verify restock warning appears
    const stockConfig: ShopConfig = {
      ...base,
      business_type: "sell_from_stock",
      items: [
        {
          ...base.items[0],
          unit_cost: 10,
          stock_qty: 2,
          low_stock_at: 3,
          recipe: [],
        },
      ],
      ingredients: [],
    };
    await saveShopConfig(db, OWNER_A, stockConfig, { shopId });

    const stockPlan = buildPlan(await loadPlanData(shopId), "2026-12-03");
    expect(stockPlan.stock).toEqual([expect.objectContaining({ name: "Kuih Talam", reserved: 3, left: 2, restock: true })]);
    expect(stockPlan.cost).toBe(30);
    expect(stockPlan.profit).toBe(30);
  });
});

describe("timelessFact (run 7 N2)", () => {
  it("drops shop notes with a day or time, keeps the rest", async () => {
    const { timelessFact } = await import("@/lib/setup");
    expect(timelessFact("Tempat pengambilan: ambil esok petang")).toBe(false);
    expect(timelessFact("Ambil di rumah, Skudai")).toBe(true);
    expect(mergeDraft(emptyDraft("ms"), { facts: ["Halal", "ambil esok petang"] }).facts).toEqual(["Halal"]);
  });
});
