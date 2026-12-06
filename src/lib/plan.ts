// dayPlan (P07a): what to make / buy / restock for a day, plus revenue, cost and profit.
// buildPlan is pure maths; dayPlan loads the shop's rows and calls it.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlanResult } from "./schemas";

type Num = number | string; // numeric columns: PostgREST sends numbers, pg drivers send strings
export type PlanData = {
  shop: { business_type: "made_to_order" | "sell_from_stock"; lead_time_days: number };
  items: { id: string; name: string; unit: string; unit_cost: Num | null; stock_qty: number | null; low_stock_at: number | null; active: boolean }[];
  ingredients: { id: string; name: string; buy_unit: string; cost_per_buy_unit: Num; in_pantry: Num }[];
  recipe_lines: { item_id: string; ingredient_id: string; qty_per_unit: Num }[];
  /** Non-cancelled orders of the shop, any date. `review`: still waiting for the seller (see ORDER_IN_REVIEW). */
  orders: { id: string; status: string; pay_status: string; pickup_at: string | Date | null; review?: boolean; order_lines: { item_id: string; qty: number; unit_price: Num }[] }[];
};

/** SQL (orders aliased `o`): the order's source message is still needs_review (Perlu semak) and the seller hasn't
 *  sent her reply to it yet. Such orders stay out of the plan until she does (team decision, 5 Dec). */
export const ORDER_IN_REVIEW = `exists (select 1 from messages m where m.id = o.source_message_id and m.status = 'needs_review'
  and not exists (select 1 from messages r where r.reply_to = m.id and r.status = 'sent'))`;

/** The one rule for an order that counts in money totals and order counts, on every page (U3): not cancelled, not
 *  past the day's capacity (#192) and not waiting for the seller's review. `review` as in ORDER_IN_REVIEW. */
export const isCounted = (o: { status: string; review?: boolean }): boolean =>
  o.status !== "cancelled" && o.status !== "over_capacity" && !o.review;

/** isCounted as SQL, orders aliased `o`. */
export const ORDER_COUNTED = `(o.status not in ('cancelled', 'over_capacity') and not ${ORDER_IN_REVIEW})`;

const DAY = 86_400_000;
const sen = (rm: number) => Math.round(rm * 100); // money maths in whole sen
const rm = (s: number) => s / 100;

/** `date` is a Malaysia (UTC+8) day; the window covers lead_time_days days from it.
 *  previous_profit is the same window one week earlier, null when that window had no orders. */
export function buildPlan(d: PlanData, date: string): PlanResult {
  const prev = windowPlan(d, new Date(Date.parse(`${date}T00:00:00Z`) - 7 * DAY).toISOString().slice(0, 10));
  return { ...windowPlan(d, date), previous_profit: prev.order_count ? prev.profit : null };
}

function windowPlan(d: PlanData, date: string): Omit<PlanResult, "previous_profit"> {
  const start = Date.parse(`${date}T00:00:00+08:00`);
  const end = start + Math.max(1, d.shop.lead_time_days) * DAY;
  const live = d.orders.filter((o) => o.status !== "cancelled");
  const timed = live.filter((o) => {
    const t = o.pickup_at == null ? NaN : new Date(o.pickup_at).getTime();
    return t >= start && t < end;
  });
  // #192: an order past the day's capacity isn't made until the seller sorts it out, so it is left out and counted apart
  const full = timed.filter((o) => o.status === "over_capacity");
  const inWindow = timed.filter(isCounted);

  const qty = new Map<string, number>();
  let revenue = 0;
  for (const l of inWindow.flatMap((o) => o.order_lines)) {
    qty.set(l.item_id, (qty.get(l.item_id) ?? 0) + l.qty);
    revenue += l.qty * sen(Number(l.unit_price));
  }

  const ing = new Map(d.ingredients.map((g) => [g.id, g]));
  const recipe = (itemId: string) => d.recipe_lines.filter((r) => r.item_id === itemId);
  // made_to_order cost comes from the recipe (stays right after recipe edits); stock uses buy-in price
  const unitCost = (it: PlanData["items"][number]) =>
    d.shop.business_type === "made_to_order" && recipe(it.id).length
      ? recipe(it.id).reduce((s, r) => s + Number(r.qty_per_unit) * Number(ing.get(r.ingredient_id)!.cost_per_buy_unit), 0)
      : Number(it.unit_cost ?? 0);
  let cost = 0;
  for (const it of d.items) cost += (qty.get(it.id) ?? 0) * sen(unitCost(it));

  const ordered = d.items.filter((it) => qty.has(it.id));
  const make: PlanResult["make"] = [];
  const shopping: PlanResult["shopping"] = [];
  const stock: PlanResult["stock"] = [];

  if (d.shop.business_type === "made_to_order") {
    for (const it of ordered) make.push({ item_id: it.id, name: it.name, unit: it.unit, qty: qty.get(it.id)! });
    const need = new Map<string, number>();
    for (const it of ordered)
      for (const r of recipe(it.id))
        need.set(r.ingredient_id, (need.get(r.ingredient_id) ?? 0) + qty.get(it.id)! * Number(r.qty_per_unit));
    for (const g of d.ingredients) {
      const short = Math.round(((need.get(g.id) ?? 0) - Number(g.in_pantry)) * 1000) / 1000; // drop float noise
      if (short <= 0) continue;
      const buy = Math.ceil(short); // whole buy units: 0.65 tin → 1 tin
      shopping.push({ ingredient_id: g.id, name: g.name, buy_unit: g.buy_unit, need: buy, cost: rm(buy * sen(Number(g.cost_per_buy_unit))) });
    }
  } else {
    for (const it of d.items.filter((i) => i.active || qty.has(i.id))) {
      const left = it.stock_qty ?? 0; // already net of open reservations
      stock.push({ item_id: it.id, name: it.name, reserved: qty.get(it.id) ?? 0, left, restock: it.low_stock_at != null && left <= it.low_stock_at });
    }
  }

  return {
    date,
    make,
    shopping,
    stock,
    no_pickup_order_ids: live.filter((o) => o.pickup_at == null && o.status !== "done").map((o) => o.id),
    revenue: rm(revenue),
    cost: rm(cost),
    profit: rm(revenue - cost),
    order_count: inWindow.length,
    unpaid_count: inWindow.filter((o) => o.pay_status !== "paid").length, // 'check' = slip not yet confirmed
    pending_review: timed.filter((o) => o.review && o.status !== "over_capacity").length,
    over_capacity: full.length,
  };
}

/** Plan for `date` (YYYY-MM-DD, Malaysia time). Pass userDb() so RLS applies. */
export async function dayPlan(db: SupabaseClient, shopId: string, date: string): Promise<PlanResult> {
  const one = async <T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>) => {
    const { data, error } = await p;
    if (error || data == null) throw new Error(`dayPlan: ${error?.message ?? "not found"}`);
    return data;
  };
  const [shop, items, ingredients, orders, held] = await Promise.all([
    one(db.from("shops").select("business_type, lead_time_days").eq("id", shopId).single()),
    one(db.from("items").select("id, name, unit, unit_cost, stock_qty, low_stock_at, active").eq("shop_id", shopId)),
    one(db.from("ingredients").select("id, name, buy_unit, cost_per_buy_unit, in_pantry").eq("shop_id", shopId)),
    // shortcut: reads every non-cancelled order of the shop; add a pickup_at range filter if order history grows large
    one(db.from("orders").select("id, status, pay_status, pickup_at, source_message_id, order_lines(item_id, qty, unit_price)").eq("shop_id", shopId).neq("status", "cancelled")),
    one(db.from("messages").select("id").eq("shop_id", shopId).eq("status", "needs_review")),
  ]);
  const heldIds = (held as { id: string }[]).map((m) => m.id);
  const [recipe_lines, sent] = await Promise.all([
    one(db.from("recipe_lines").select("item_id, ingredient_id, qty_per_unit").in("item_id", (items as PlanData["items"]).map((i) => i.id))),
    one(db.from("messages").select("reply_to").eq("status", "sent").in("reply_to", heldIds)),
  ]);
  // same rule as ORDER_IN_REVIEW
  const review = new Set(heldIds.filter((id) => !(sent as { reply_to: string }[]).some((r) => r.reply_to === id)));
  const marked = (orders as (PlanData["orders"][number] & { source_message_id: string | null })[]).map((o) => ({ ...o, review: review.has(o.source_message_id ?? "") }));
  return buildPlan({ shop, items, ingredients, recipe_lines, orders: marked } as PlanData, date);
}
