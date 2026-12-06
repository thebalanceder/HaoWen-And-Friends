// P12 Setup by chatting + Settings: shared ShopConfig draft logic, AI turn runner, and DB save/load.
// Pure helpers & types are safe for client components; callJson is loaded lazily on the server.
import { z } from "zod";
import type { Db, Query } from "./orders";
import { ShopConfig } from "./schemas";
import { recheckShop } from "./capacity";

export const TranscriptEntry = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string(),
  hasImage: z.boolean().optional(),
});
export type TranscriptEntry = z.infer<typeof TranscriptEntry>;

export const SetupDraft = ShopConfig.extend({
  name: z.string(),
  business_type: z.enum(["made_to_order", "sell_from_stock"]).nullable(),
});
export type SetupDraft = z.infer<typeof SetupDraft>;

export const SetupAiOutput = z.object({
  reply: z.string().min(1),
  draft: SetupDraft,
  quick_replies: z.array(z.string()).max(4),
  ready: z.boolean(),
});
export type SetupAiOutput = z.infer<typeof SetupAiOutput>;

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

export function emptyDraft(language: "ms" | "en" = "ms"): SetupDraft {
  return {
    name: "",
    business_type: null,
    language,
    tone_examples: [],
    facts: [],
    unanswered_hours: 3,
    lead_time_days: 1,
    telegram_enabled: false,
    items: [],
    ingredients: [],
  };
}

export function isDraftReady(draft: SetupDraft): boolean {
  return draft.name.trim().length > 0 && draft.business_type !== null && draft.items.length > 0 && ShopConfig.safeParse(draft).success;
}

export function toShopConfig(draft: SetupDraft): ShopConfig {
  return ShopConfig.parse(draft);
}

/** Merge an incoming partial draft into the previous draft without dropping collected data. */
export function mergeDraft(prev: SetupDraft, patch: Partial<SetupDraft>): SetupDraft {
  const itemsByKey = new Map<string, SetupDraft["items"][number]>();
  for (const item of prev.items) itemsByKey.set(norm(item.name), item);
  for (const item of patch.items ?? []) {
    const key = norm(item.name);
    if (!key) continue;
    const old = itemsByKey.get(key);
    if (old) {
      const aliasMap = new Map<string, string>();
      for (const a of [...old.aliases, ...item.aliases]) {
        const k = norm(a);
        if (k && !aliasMap.has(k)) aliasMap.set(k, a.trim());
      }
      itemsByKey.set(key, {
        ...old,
        ...item,
        name: old.name || item.name,
        aliases: [...aliasMap.values()],
        unit_cost: item.unit_cost ?? old.unit_cost,
        stock_qty: item.stock_qty ?? old.stock_qty,
        low_stock_at: item.low_stock_at ?? old.low_stock_at,
        daily_capacity: item.daily_capacity ?? old.daily_capacity,
        recipe: item.recipe.length > 0 ? item.recipe : old.recipe,
      });
    } else {
      itemsByKey.set(key, item);
    }
  }

  const ingByKey = new Map<string, SetupDraft["ingredients"][number]>();
  for (const ing of prev.ingredients) ingByKey.set(norm(ing.name), ing);
  for (const ing of patch.ingredients ?? []) {
    const key = norm(ing.name);
    if (!key) continue;
    const old = ingByKey.get(key);
    ingByKey.set(key, old ? { ...old, ...ing, name: old.name || ing.name } : ing);
  }

  const toneSet = new Map<string, string>();
  for (const ex of [...prev.tone_examples, ...(patch.tone_examples ?? [])]) {
    const t = ex.trim();
    if (t && !toneSet.has(norm(t))) toneSet.set(norm(t), t);
  }

  return {
    name: patch.name?.trim() ? patch.name.trim() : prev.name,
    business_type: patch.business_type ?? prev.business_type,
    language: patch.language ?? prev.language,
    tone_examples: [...toneSet.values()].slice(0, 5),
    facts: patch.facts?.length ? patch.facts : prev.facts ?? [], // zod defaults an omitted list to []: don't wipe saved facts
    unanswered_hours: patch.unanswered_hours ?? prev.unanswered_hours,
    lead_time_days: patch.lead_time_days ?? prev.lead_time_days,
    telegram_enabled: patch.telegram_enabled ?? prev.telegram_enabled,
    items: [...itemsByKey.values()],
    ingredients: [...ingByKey.values()],
  };
}

export function buildSetupPrompt(input: {
  message: string;
  hasImage: boolean;
  draft: SetupDraft;
  transcript: TranscriptEntry[];
}): string {
  const history = input.transcript
    .slice(-10)
    .map((t) => `${t.role === "user" ? "Seller" : "Assistant"}: ${t.text}${t.hasImage ? " [attached price-list photo]" : ""}`)
    .join("\n");

  return [
    "You are KedaiAgent's friendly shop setup assistant for Malaysian WhatsApp micro-sellers.",
    "Goal: help the seller configure their shop in under 2 minutes by asking ONE short, plain question at a time.",
    "Reply in the same language the seller uses (Bahasa Melayu or English). Never use jargon.",
    "Collect these fields into `draft`:",
    "1. `name`: shop name.",
    "2. `business_type`: 'made_to_order' (kuih, cakes, food, bouquets, crafts) or 'sell_from_stock' (bundle, clothes, merch, frozen food).",
    "3. `items`: name, price (RM, never invent prices not stated or shown in the photo), unit (kotak, pek, helai, pcs, etc.), common short aliases (e.g. 'sm' for 'Seri Muka'), optional `daily_capacity` (made_to_order) or `stock_qty`/`low_stock_at`/`unit_cost` (sell_from_stock).",
    "4. If made_to_order: optional `ingredients` (name, buy_unit, cost_per_buy_unit, in_pantry) and `recipe` per item, plus `lead_time_days`.",
    "5. `tone_examples`: up to 3 examples of how the seller normally replies to customers on WhatsApp.",
    "6. Optional `facts`: short shop facts customers ask about (pickup place, halal, payment method, minimum order), one per entry. Send the whole list when it changes.",
    input.hasImage
      ? "A menu / price-list photo is attached. Read EVERY visible item, its price in RM, unit, and useful Malay/English aliases into `draft.items`. Confirm what you found."
      : "",
    "Always preserve existing fields in `draft` unless the seller explicitly asks to change them.",
    "Set `ready: true` when name, business_type, and at least 1 item with price are filled (and you've asked about tone or the seller says they are done).",
    "Give 2-3 short `quick_replies` matching the current question (e.g. ['Buat ikut tempahan', 'Jual stok sedia ada'] when business_type is null).",
    "",
    `Current draft JSON:\n${JSON.stringify(input.draft)}`,
    history ? `\nConversation so far:\n${history}` : "",
    `\nSeller's latest message: ${input.message || "(sent a price-list photo)"}`,
  ]
    .filter(Boolean)
    .join("\n");
}

type CallFn = <S extends z.ZodType>(prompt: string, schema: S, images?: string[]) => Promise<z.infer<S>>;

/** Run one setup chat turn. Pure & stateless: writes nothing to the DB. */
export async function runSetupTurn(
  input: {
    message: string;
    image?: string;
    draft: SetupDraft;
    transcript: TranscriptEntry[];
  },
  deps?: { call?: CallFn },
): Promise<SetupAiOutput> {
  const call: CallFn = deps?.call ?? (await import("./ilmu")).callJson;
  const prompt = buildSetupPrompt({
    message: input.message,
    hasImage: Boolean(input.image),
    draft: input.draft,
    transcript: input.transcript,
  });

  try {
    const out = await call(prompt, SetupAiOutput, input.image ? [input.image] : []);
    const merged = mergeDraft(input.draft, out.draft);
    return {
      reply: out.reply,
      draft: merged,
      quick_replies: out.quick_replies,
      ready: out.ready && isDraftReady(merged),
    };
  } catch (e) {
    if (e instanceof Error && e.name === "AiPaused") throw e;
    if (e instanceof Error && e.name === "AiInvalid") {
      const isEn = input.draft.language === "en";
      return {
        reply: isEn
          ? "Sorry, I didn't quite catch that. Could you tell me your shop name or items and prices?"
          : "Maaf, saya kurang jelas tadi. Boleh beritahu nama kedai atau senarai item dan harganya?",
        draft: input.draft,
        quick_replies:
          input.draft.business_type === null
            ? isEn
              ? ["Made to order", "Sell from stock"]
              : ["Buat ikut tempahan", "Jual stok sedia ada"]
            : [],
        ready: isDraftReady(input.draft),
      };
    }
    throw e;
  }
}

async function loadShopConfigWith(q: Query, ownerUserId: string, shopId: string): Promise<ShopConfig | null> {
  const shopRow = (
    await q.query<{
      id: string;
      name: string;
      business_type: "made_to_order" | "sell_from_stock";
      language: "ms" | "en";
      tone_examples: string[];
      facts: string[];
      unanswered_hours: number;
      lead_time_days: number;
      telegram_enabled: boolean;
    }>(
      `select id, name, business_type, language, tone_examples, facts, unanswered_hours, lead_time_days, telegram_enabled
       from shops where id = $1 and owner_user_id = $2`,
      [shopId, ownerUserId],
    )
  ).rows[0];
  if (!shopRow) return null;

  const items = (
    await q.query<{
      id: string;
      name: string;
      aliases: string[];
      unit: string;
      price: string | number;
      unit_cost: string | number | null;
      stock_qty: number | null;
      low_stock_at: number | null;
      daily_capacity: number | null;
    }>(
      `select id, name, aliases, unit, price, unit_cost, stock_qty, low_stock_at, daily_capacity
       from items where shop_id = $1 and active = true order by name`,
      [shopId],
    )
  ).rows;

  const ingredients = (
    await q.query<{
      id: string;
      name: string;
      buy_unit: string;
      cost_per_buy_unit: string | number;
      in_pantry: string | number;
    }>(
      `select id, name, buy_unit, cost_per_buy_unit, in_pantry
       from ingredients where shop_id = $1 order by name`,
      [shopId],
    )
  ).rows;

  const ingNameById = new Map(ingredients.map((g) => [g.id, g.name]));
  const recipeRows = items.length
    ? (
        await q.query<{ item_id: string; ingredient_id: string; qty_per_unit: string | number }>(
          `select item_id, ingredient_id, qty_per_unit from recipe_lines where item_id = any($1::uuid[])`,
          [items.map((i) => i.id)],
        )
      ).rows
    : [];

  const recipesByItem = new Map<string, { ingredient: string; qty_per_unit: number }[]>();
  for (const r of recipeRows) {
    const ingName = ingNameById.get(r.ingredient_id);
    if (!ingName) continue;
    const list = recipesByItem.get(r.item_id) ?? [];
    list.push({ ingredient: ingName, qty_per_unit: Number(r.qty_per_unit) });
    recipesByItem.set(r.item_id, list);
  }

  return ShopConfig.parse({
    name: shopRow.name,
    business_type: shopRow.business_type,
    language: shopRow.language === "en" ? "en" : "ms",
    tone_examples: shopRow.tone_examples ?? [],
    facts: shopRow.facts ?? [],
    unanswered_hours: Number(shopRow.unanswered_hours),
    lead_time_days: Number(shopRow.lead_time_days),
    telegram_enabled: Boolean(shopRow.telegram_enabled),
    items: items.map((it) => ({
      name: it.name,
      aliases: it.aliases ?? [],
      unit: it.unit,
      price: Number(it.price),
      unit_cost: it.unit_cost == null ? null : Number(it.unit_cost),
      stock_qty: it.stock_qty == null ? null : Number(it.stock_qty),
      low_stock_at: it.low_stock_at == null ? null : Number(it.low_stock_at),
      daily_capacity: it.daily_capacity == null ? null : Number(it.daily_capacity),
      recipe: recipesByItem.get(it.id) ?? [],
    })),
    ingredients: ingredients.map((g) => ({
      name: g.name,
      buy_unit: g.buy_unit,
      cost_per_buy_unit: Number(g.cost_per_buy_unit),
      in_pantry: Number(g.in_pantry),
    })),
  });
}

/** Load a seller's shop as ShopConfig, or null if not found / not owned. */
export async function loadShopConfig(db: Query, ownerUserId: string, shopId: string): Promise<ShopConfig | null> {
  return loadShopConfigWith(db, ownerUserId, shopId);
}

/**
 * Persist a ShopConfig in one transaction.
 * - Without opts.shopId: creates a new shop + setup_sessions row + activity_log entry.
 * - With opts.shopId: verifies ownership, updates shop/items/ingredients/recipes safely, logs settings_saved.
 */
export async function saveShopConfig(
  db: Db,
  ownerUserId: string,
  config: ShopConfig,
  opts?: { shopId?: string; transcript?: TranscriptEntry[] },
): Promise<{ shopId: string; config: ShopConfig }> {
  const valid = ShopConfig.parse(config);

  return db.transaction(async (tx) => {
    let shopId = opts?.shopId;
    let before: ShopConfig | null = null;

    if (shopId) {
      before = await loadShopConfigWith(tx, ownerUserId, shopId);
      if (!before) throw new Error("Shop not found");
      await tx.query(
        `update shops
         set name = $1, business_type = $2, language = $3, tone_examples = $4,
             unanswered_hours = $5, lead_time_days = $6, telegram_enabled = $7, facts = $10
         where id = $8 and owner_user_id = $9`,
        [
          valid.name,
          valid.business_type,
          valid.language,
          valid.tone_examples,
          valid.unanswered_hours,
          valid.lead_time_days,
          valid.telegram_enabled,
          shopId,
          ownerUserId,
          valid.facts,
        ],
      );
    } else {
      const inserted = await tx.query<{ id: string }>(
        `insert into shops (owner_user_id, name, business_type, is_demo, language, tone_examples, unanswered_hours, lead_time_days, telegram_enabled, facts)
         values ($1, $2, $3, false, $4, $5, $6, $7, $8, $9)
         returning id`,
        [
          ownerUserId,
          valid.name,
          valid.business_type,
          valid.language,
          valid.tone_examples,
          valid.unanswered_hours,
          valid.lead_time_days,
          valid.telegram_enabled,
          valid.facts,
        ],
      );
      shopId = inserted.rows[0].id;
    }

    // 1. Sync ingredients
    const existingIngs = (
      await tx.query<{ id: string; name: string }>(`select id, name from ingredients where shop_id = $1`, [shopId])
    ).rows;
    const existingIngByKey = new Map(existingIngs.map((g) => [norm(g.name), g.id]));
    const ingIdByKey = new Map<string, string>();
    const ingCostByKey = new Map<string, number>();

    for (const ing of valid.ingredients) {
      const key = norm(ing.name);
      const existingId = existingIngByKey.get(key);
      if (existingId) {
        await tx.query(
          `update ingredients set name = $1, buy_unit = $2, cost_per_buy_unit = $3, in_pantry = $4 where id = $5`,
          [ing.name, ing.buy_unit, ing.cost_per_buy_unit, ing.in_pantry, existingId],
        );
        ingIdByKey.set(key, existingId);
      } else {
        const res = await tx.query<{ id: string }>(
          `insert into ingredients (shop_id, name, buy_unit, cost_per_buy_unit, in_pantry)
           values ($1, $2, $3, $4, $5) returning id`,
          [shopId, ing.name, ing.buy_unit, ing.cost_per_buy_unit, ing.in_pantry],
        );
        ingIdByKey.set(key, res.rows[0].id);
      }
      ingCostByKey.set(key, ing.cost_per_buy_unit);
    }

    const removedIngIds = existingIngs.filter((g) => !ingIdByKey.has(norm(g.name))).map((g) => g.id);
    if (removedIngIds.length) {
      await tx.query(`delete from ingredients where id = any($1::uuid[])`, [removedIngIds]);
    }

    // 2. Sync items (preserve IDs so order_lines FKs stay valid; soft-deactivate removed items used in orders)
    const existingItems = (
      await tx.query<{ id: string; name: string }>(`select id, name from items where shop_id = $1`, [shopId])
    ).rows;
    const existingItemByKey = new Map(existingItems.map((i) => [norm(i.name), i.id]));
    const activeItemIds = new Map<string, string>();

    for (const item of valid.items) {
      const key = norm(item.name);
      const computedUnitCost =
        item.unit_cost != null
          ? item.unit_cost
          : valid.business_type === "made_to_order" && item.recipe.length > 0
            ? Math.round(
                item.recipe.reduce((sum, r) => sum + r.qty_per_unit * (ingCostByKey.get(norm(r.ingredient)) ?? 0), 0) *
                  100,
              ) / 100
            : null;

      const existingId = existingItemByKey.get(key);
      if (existingId) {
        await tx.query(
          `update items
           set name = $1, aliases = $2, unit = $3, price = $4, unit_cost = $5,
               stock_qty = $6, low_stock_at = $7, daily_capacity = $8, active = true
           where id = $9`,
          [
            item.name,
            item.aliases,
            item.unit,
            item.price,
            computedUnitCost,
            item.stock_qty,
            item.low_stock_at,
            item.daily_capacity,
            existingId,
          ],
        );
        activeItemIds.set(key, existingId);
      } else {
        const res = await tx.query<{ id: string }>(
          `insert into items (shop_id, name, aliases, unit, price, unit_cost, stock_qty, low_stock_at, daily_capacity, active)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, true) returning id`,
          [
            shopId,
            item.name,
            item.aliases,
            item.unit,
            item.price,
            computedUnitCost,
            item.stock_qty,
            item.low_stock_at,
            item.daily_capacity,
          ],
        );
        activeItemIds.set(key, res.rows[0].id);
      }
    }

    const removedItems = existingItems.filter((i) => !activeItemIds.has(norm(i.name)));
    for (const rem of removedItems) {
      const used = (await tx.query<{ n: number }>(`select count(*)::int as n from order_lines where item_id = $1`, [rem.id])).rows[0]?.n ?? 0;
      if (used > 0) {
        await tx.query(`update items set active = false where id = $1`, [rem.id]);
      } else {
        await tx.query(`delete from items where id = $1`, [rem.id]);
      }
    }

    // 3. Replace recipe_lines for active items
    const allActiveIds = [...activeItemIds.values()];
    if (allActiveIds.length) {
      await tx.query(`delete from recipe_lines where item_id = any($1::uuid[])`, [allActiveIds]);
    }
    for (const item of valid.items) {
      const itemId = activeItemIds.get(norm(item.name));
      if (!itemId) continue;
      for (const r of item.recipe) {
        const ingId = ingIdByKey.get(norm(r.ingredient));
        if (!ingId) continue;
        await tx.query(
          `insert into recipe_lines (item_id, ingredient_id, qty_per_unit) values ($1, $2, $3)
           on conflict (item_id, ingredient_id) do update set qty_per_unit = excluded.qty_per_unit`,
          [itemId, ingId, r.qty_per_unit],
        );
      }
    }

    // a raised daily capacity may fit orders that were waiting
    await recheckShop(tx, shopId);

    // 4. Record setup_sessions on first Save (nothing was written before Save)
    if (!opts?.shopId) {
      await tx.query(
        `insert into setup_sessions (shop_id, transcript, draft, saved_at) values ($1, $2::text::jsonb, $3::text::jsonb, now())`,
        [shopId, JSON.stringify(opts?.transcript ?? []), JSON.stringify(valid)],
      );
    }

    // 5. Log settings_saved in activity_log
    await tx.query(
      `insert into activity_log (shop_id, actor, kind, entity, entity_id, before, after)
       values ($1, 'seller', 'settings_saved', 'shops', $1, $2::text::jsonb, $3::text::jsonb)`,
      [shopId, before ? JSON.stringify(before) : null, JSON.stringify(valid)],
    );

    return { shopId, config: valid };
  });
}
