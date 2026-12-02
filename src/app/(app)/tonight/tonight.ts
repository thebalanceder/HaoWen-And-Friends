// P07 Tonight data layer. Plain functions over a Db so tests run on PGlite; page.tsx wires in serverDb().
// The plan maths is B1's buildPlan (src/lib/plan.ts); this file only reads the rows it needs.
import { tomorrowMY } from "@/lib/demo";
import type { Db, Query } from "@/lib/orders";
import { buildPlan, type PlanData } from "@/lib/plan";
import { AiResult, type Channel, type PlanResult } from "@/lib/schemas";
import { b1Fixes, runFix, type FixResult, type OrderFixes } from "../orders/fix";
import { jsonObject, loadOrderCards, type OrderCard } from "../orders/orders";

/** The rows buildPlan needs, read with plain SQL (dayPlan reads the same through supabase-js). */
export async function loadPlanData(q: Query, shopId: string): Promise<PlanData> {
  const [shop, items, ingredients, recipe, orders, lines] = await Promise.all([
    q.query<PlanData["shop"]>(`select business_type, lead_time_days from shops where id = $1`, [shopId]),
    q.query<PlanData["items"][number]>(
      `select id, name, unit, unit_cost, stock_qty, low_stock_at, active from items where shop_id = $1`, [shopId]),
    q.query<PlanData["ingredients"][number]>(
      `select id, name, buy_unit, cost_per_buy_unit, in_pantry from ingredients where shop_id = $1`, [shopId]),
    q.query<PlanData["recipe_lines"][number]>(`
      select r.item_id, r.ingredient_id, r.qty_per_unit from recipe_lines r join items i on i.id = r.item_id
      where i.shop_id = $1`, [shopId]),
    q.query<{ id: string; status: string; pickup_at: string | Date | null }>(
      `select id, status, pickup_at from orders where shop_id = $1 and status <> 'cancelled'`, [shopId]),
    q.query<{ order_id: string; item_id: string; qty: number; unit_price: string | number }>(`
      select l.order_id, l.item_id, l.qty, l.unit_price from order_lines l join orders o on o.id = l.order_id
      where o.shop_id = $1 and o.status <> 'cancelled'`, [shopId]),
  ]);
  if (!shop.rows[0]) throw new Error("tonight: shop not found");
  const byOrder = new Map<string, PlanData["orders"][number]["order_lines"]>();
  for (const l of lines.rows) byOrder.set(l.order_id, [...(byOrder.get(l.order_id) ?? []), l]);
  return {
    shop: shop.rows[0],
    items: items.rows,
    ingredients: ingredients.rows,
    recipe_lines: recipe.rows,
    orders: orders.rows.map((o) => ({ ...o, order_lines: byOrder.get(o.id) ?? [] })),
  };
}

export type LookItem = {
  messageId: string;
  customerId: string;
  customer: string;
  channel: Channel;
  text: string | null;
  sentAt: string;
  status: "needs_review" | "ai_paused";
  reason: string; // ambiguous_order, unknown_item, no_pickup, rate_limit, … ("unknown" when ai_json has none)
  want: { item: string; qty: number }[]; // what the customer asked for, as the AI read it (names, never prices)
  candidates: OrderCard[]; // ambiguous_order: the orders the change could be for; open ones only
};

type LookRow = {
  id: string; customer_id: string; display_name: string; channel: Channel; text: string | null;
  sent_at: string | Date; status: LookItem["status"]; ai_json: unknown;
};

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Incoming messages the AI couldn't settle, newest first. Candidates are re-read from the DB, so a candidate that
 *  was cancelled or collected since drops out. */
export async function loadLook(q: Query, shopId: string): Promise<LookItem[]> {
  const { rows } = await q.query<LookRow>(`
    select m.id, m.customer_id, c.display_name, m.channel, m.text, m.sent_at, m.status, m.ai_json
    from messages m join customers c on c.id = m.customer_id
    where m.shop_id = $1 and m.direction = 'in' and m.status in ('needs_review', 'ai_paused')
    order by m.sent_at desc, m.created_at desc`, [shopId]);
  const parsed = rows.map((r) => ({ r, j: jsonObject(r.ai_json) }));
  const ids = [...new Set(parsed.flatMap(({ j }) => strings(j?.candidate_order_ids)))];
  const cards = new Map((await loadOrderCards(q, shopId, { ids, statuses: LIVE })).map((o) => [o.id, o]));
  return parsed.map(({ r, j }) => {
    const ai = AiResult.safeParse(jsonObject(j?.ai));
    return {
      messageId: r.id, customerId: r.customer_id, customer: r.display_name, channel: r.channel, text: r.text,
      sentAt: new Date(r.sent_at).toISOString(), status: r.status,
      reason: typeof j?.reason === "string" ? j.reason : "unknown",
      want: ai.success ? ai.data.lines : [],
      candidates: strings(j?.candidate_order_ids).flatMap((id) => cards.get(id) ?? []),
    };
  });
}

const LIVE: OrderCard["status"][] = ["open", "over_capacity"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The seller taps one candidate order for a message the AI couldn't place. Only a live candidate of this shop's
 *  needs_review message goes on to B1; anything else is refused here. */
export async function pickOrder(
  db: Db, shopId: string, messageId: string, orderId: string, fixes: OrderFixes = b1Fixes,
): Promise<FixResult> {
  if (!UUID.test(messageId) || !UUID.test(orderId)) return { ok: false, error: "refused" };
  const { rows } = await db.query<{ ai_json: unknown }>(`
    select ai_json from messages where id = $1 and shop_id = $2 and direction = 'in' and status = 'needs_review'`,
    [messageId, shopId]);
  if (!rows[0] || !strings(jsonObject(rows[0].ai_json)?.candidate_order_ids).includes(orderId))
    return { ok: false, error: "refused" };
  if ((await loadOrderCards(db, shopId, { ids: [orderId], statuses: LIVE })).length === 0)
    return { ok: false, error: "refused" };
  return runFix(() => fixes.resolveChange(db, shopId, messageId, orderId));
}

export type ApproveItem = {
  id: string;
  customerId: string;
  customer: string;
  text: string;
  question: string | null; // the customer's message it answers
  simulated: boolean; // AGENTS.md rule 8: labelled in the UI
};

/** Draft replies waiting on the seller's tap, oldest first (the longest wait on top). Approving is P08. */
export async function loadApprove(q: Query, shopId: string): Promise<ApproveItem[]> {
  const { rows } = await q.query<{ id: string; customer_id: string; display_name: string; text: string | null;
    question: string | null; channel: Channel }>(`
    select d.id, d.customer_id, c.display_name, d.text, m.text as question, d.channel
    from messages d join customers c on c.id = d.customer_id left join messages m on m.id = d.reply_to
    where d.shop_id = $1 and d.direction = 'out' and d.status = 'draft'
    order by d.sent_at, d.created_at`, [shopId]);
  return rows.map((r) => ({
    id: r.id, customerId: r.customer_id, customer: r.display_name, text: r.text ?? "", question: r.question,
    simulated: r.channel === "simulator",
  }));
}

export type Tonight = { date: string; plan: PlanResult; look: LookItem[]; approve: ApproveItem[] };

const MYT = 8 * 3600_000;
const NIGHT_ENDS_AT = 5; // until 5 am the seller is still up for the coming morning's pickups

/** Which Malaysia day Tonight plans: tomorrow in the evening, today in the small hours, or the seller's pick. */
export function planDate(now: Date, pick?: "today" | "tomorrow"): string {
  const today = new Date(now.getTime() + MYT).toISOString().slice(0, 10);
  if (pick === "today") return today;
  if (pick === "tomorrow") return tomorrowMY(now);
  return new Date(now.getTime() + MYT).getUTCHours() < NIGHT_ENDS_AT ? today : tomorrowMY(now);
}

/** Everything Tonight shows; the plan is for `date` (YYYY-MM-DD, Malaysia time, see planDate). */
export async function loadTonight(db: Db, shopId: string, date: string): Promise<Tonight> {
  const [data, look, approve] = await Promise.all([loadPlanData(db, shopId), loadLook(db, shopId), loadApprove(db, shopId)]);
  return { date, plan: buildPlan(data, date), look, approve };
}
