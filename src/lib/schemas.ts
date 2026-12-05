// Shared contract for all builders. Changes only through B1 (AGENTS.md rule 3).
import { z } from "zod";

const id = z.string().min(1);
const isoTime = z.string().datetime({ offset: true });
const money = z.number().nonnegative(); // RM, 2 dp in the DB

export const Channel = z.enum(["paste", "screenshot", "export", "simulator", "telegram", "form"]);
export type Channel = z.infer<typeof Channel>;

export const Label = z.enum(["order", "change", "cancel", "payment", "question", "complaint", "other"]);
export type Label = z.infer<typeof Label>;

export const PaymentMethod = z.enum(["cod", "transfer"]);
export type PaymentMethod = z.infer<typeof PaymentMethod>;

/** shops.status (#140): open = Buka, full = Penuh malam ini (no new orders for today), closed = Tutup (no new orders). */
export const ShopStatus = z.enum(["open", "full", "closed"]);
export type ShopStatus = z.infer<typeof ShopStatus>;

export const MessageStatus = z.enum([
  "new", "processed", "needs_review", "ai_paused", "queued", "draft", "sent", "discarded", "failed",
]);
export type MessageStatus = z.infer<typeof MessageStatus>;

/** What every input adapter (paste, screenshot, export, simulator, telegram, form) hands to processMessage. */
export const NormalizedMessage = z
  .object({
    sender: z.string().min(1).optional(),
    text: z.string().optional(),
    image: z.string().optional(), // Supabase Storage path or data URL
    sent_at: isoTime,
    channel: Channel,
  })
  .refine((m) => m.text || m.image, { message: "text or image required" });
export type NormalizedMessage = z.infer<typeof NormalizedMessage>;

/** Strict JSON the ILMU call must return. Item names are as the customer wrote them; prices never come from here. */
export const AiResult = z.object({
  label: Label,
  lines: z.array(z.object({ item: z.string().min(1), qty: z.number().int().positive() })),
  pickup: isoTime.nullable(),
  payment_method: PaymentMethod.nullable(),
  change: z
    .object({
      op: z.enum(["set_qty", "add_item", "remove_item", "set_pickup", "set_payment"]),
      // hints for the deterministic change-target rule (match by item and/or day)
      target: z.object({ item: z.string().nullable(), pickup: isoTime.nullable() }),
    })
    .nullable(),
  confidence: z.number().min(0).max(1),
  draft: z.string(),
});
export type AiResult = z.infer<typeof AiResult>;

/** What processMessage returns. needs_review carries a reason and candidate orders (also stored in messages.ai_json). */
export const ProcessResult = z.object({
  message_id: id.nullable(),
  status: z.enum(["processed", "needs_review", "ai_paused"]),
  ai: AiResult.nullable(),
  order_id: id.nullable(),
  review_reason: z.string().nullable(),
  candidate_order_ids: z.array(id),
});
export type ProcessResult = z.infer<typeof ProcessResult>;

export const OrderLine = z.object({
  order_id: id,
  item_id: id,
  qty: z.number().int().positive(),
  unit_price: money, // copied from items.price at order time
});
export type OrderLine = z.infer<typeof OrderLine>;

export const Order = z.object({
  id,
  shop_id: id,
  customer_id: id,
  pickup_at: isoTime.nullable(),
  payment_method: PaymentMethod.nullable(),
  status: z.enum(["open", "over_capacity", "done", "cancelled"]), // done = collected
  pay_status: z.enum(["unpaid", "paid", "check"]),
  source_message_id: id.nullable(),
  changed: z.boolean(),
  created_at: isoTime,
  lines: z.array(OrderLine),
});
export type Order = z.infer<typeof Order>;

/** One shape for setup-by-chat drafts and Settings. */
export const ShopConfig = z.object({
  name: z.string().min(1),
  business_type: z.enum(["made_to_order", "sell_from_stock"]),
  language: z.enum(["ms", "en"]),
  tone_examples: z.array(z.string()),
  facts: z.array(z.string()).default([]), // short seller facts the drafts may quote (P28)
  unanswered_hours: z.number().int().positive(),
  lead_time_days: z.number().int().nonnegative(),
  telegram_enabled: z.boolean(),
  items: z.array(
    z.object({
      name: z.string().min(1),
      aliases: z.array(z.string()),
      unit: z.string().min(1),
      price: money,
      unit_cost: money.nullable(),
      stock_qty: z.number().int().nonnegative().nullable(), // sell_from_stock
      low_stock_at: z.number().int().nonnegative().nullable(),
      daily_capacity: z.number().int().positive().nullable(), // made_to_order
      recipe: z.array(z.object({ ingredient: z.string().min(1), qty_per_unit: z.number().positive() })),
    }),
  ),
  ingredients: z.array(
    z.object({
      name: z.string().min(1),
      buy_unit: z.string().min(1),
      cost_per_buy_unit: money,
      in_pantry: z.number().nonnegative(),
    }),
  ),
});
export type ShopConfig = z.infer<typeof ShopConfig>;

/** dayPlan(db, shopId, date) output (P07a). made_to_order fills make/shopping; sell_from_stock fills stock. */
export const PlanResult = z.object({
  date: z.string().date(),
  make: z.array(z.object({ item_id: id, name: z.string(), unit: z.string(), qty: z.number().int().nonnegative() })),
  shopping: z.array(
    z.object({ ingredient_id: id, name: z.string(), buy_unit: z.string(), need: z.number().nonnegative(), cost: money }),
  ),
  stock: z.array(
    z.object({ item_id: id, name: z.string(), reserved: z.number().int(), left: z.number().int(), restock: z.boolean() }),
  ),
  no_pickup_order_ids: z.array(id), // excluded from the plan and flagged
  revenue: money,
  cost: money,
  profit: z.number(),
  previous_profit: z.number().nullable(), // same window one week earlier; null = no orders then
  order_count: z.number().int().nonnegative(),
  unpaid_count: z.number().int().nonnegative(), // pay_status unpaid or check
  pending_review: z.number().int().nonnegative(), // orders in the window left out until the seller reviews them
  over_capacity: z.number().int().nonnegative(), // orders in the window past an item's daily capacity, left out (#192)
});
export type PlanResult = z.infer<typeof PlanResult>;
