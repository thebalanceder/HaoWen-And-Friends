// P07 Orders data layer. Reads only: every order write goes through fix.ts (B1's functions, #32).
import type { Db, Query } from "@/lib/orders";
import { ORDER_COUNTED } from "@/lib/plan";
import type { Order } from "@/lib/schemas";
import { textLang } from "@/lib/replies";
import type { Lang } from "@/lib/strings";
import { noticeChannel, trackOf, type NoticeChannel, type Stage, type Track } from "@/lib/tracker";
import { b1Fixes, runFix, type FixResult, type OrderFixes } from "./fix";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIVE: Order["status"][] = ["open", "over_capacity"];
const CLOSED_FOR_MS = 3 * 86_400_000; // closed orders stay listed while their pickup is under 3 days old

export type OrderLine = { itemId: string; item: string; qty: number; unit: string };
export type OrderCard = {
  id: string;
  customerId: string;
  customer: string;
  pickupAt: string | null;
  status: Order["status"];
  payStatus: Order["pay_status"];
  changed: boolean;
  total: number; // RM, from the DB's unit_price (never from the AI)
  counted: boolean; // ORDER_COUNTED: false while over capacity or waiting for review, so not in money totals yet
  lines: OrderLine[];
  track: Track; // tracker step: orders.status + orders.stage
  trackToken: string; // public /track/<token> for this order
  notice: NoticeChannel; // how a status notice reaches the customer
  phone: string | null;
  lang: Lang; // the language the customer writes in (their recent messages), else the shop's: notices use it
};

type Row = {
  id: string; customer_id: string; display_name: string; pickup_at: string | Date | null; status: Order["status"];
  pay_status: Order["pay_status"]; changed: boolean; item_id: string; item: string; unit: string; qty: number;
  unit_price: string | number; counted: boolean; stage: Stage; track_token: string; channel: string;
  phone: string | null; email: string | null; said: string | null; shop_lang: string;
};

/** jsonb read back as text-in-jsonb (live postgres.js writes) or as an object: always an object, or null. */
export function jsonObject(v: unknown): Record<string, unknown> | null {
  if (typeof v === "string") {
    try {
      return jsonObject(JSON.parse(v));
    } catch {
      return null;
    }
  }
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** Order cards of the shop, earliest pickup first (no pickup last). `ids` limits to those orders, `statuses` to those states. */
export async function loadOrderCards(
  q: Query, shopId: string, opts: { ids?: string[]; statuses?: Order["status"][] } = {},
): Promise<OrderCard[]> {
  if (opts.ids?.length === 0) return [];
  const { rows } = await q.query<Row>(`
    select o.id, o.customer_id, c.display_name, o.pickup_at, o.status, o.pay_status, o.changed, o.stage, o.track_token,
           c.channel, c.phone, c.email, ${ORDER_COUNTED} as counted, s.language as shop_lang,
           (select string_agg(m.text, ' ') from (select text from messages where customer_id = c.id and direction = 'in'
             order by sent_at desc limit 5) m) as said,
           l.item_id, i.name as item, i.unit, l.qty, l.unit_price
    from orders o join customers c on c.id = o.customer_id join shops s on s.id = o.shop_id
    left join order_lines l on l.order_id = o.id left join items i on i.id = l.item_id
    where o.shop_id = $1 and ($2::uuid[] is null or o.id = any($2::uuid[])) and ($3::text[] is null or o.status = any($3::text[]))
    order by o.pickup_at nulls last, o.created_at, o.id, i.name`, [shopId, opts.ids ?? null, opts.statuses ?? null]);
  const out = new Map<string, OrderCard>();
  for (const r of rows) {
    let o = out.get(r.id);
    if (!o) {
      o = {
        id: r.id, customerId: r.customer_id, customer: r.display_name,
        pickupAt: r.pickup_at ? new Date(r.pickup_at).toISOString() : null,
        status: r.status, payStatus: r.pay_status, changed: r.changed, total: 0, counted: r.counted, lines: [],
        track: trackOf(r.status, r.stage), trackToken: String(r.track_token),
        notice: noticeChannel(r), phone: r.phone,
        lang: textLang(r.said ?? "") ?? (r.shop_lang === "en" ? "en" : "ms"),
      };
      out.set(r.id, o);
    }
    if (r.item_id === null) continue; // an order with no lines yet
    o.lines.push({ itemId: r.item_id, item: r.item, qty: r.qty, unit: r.unit });
    o.total = Math.round(o.total * 100 + r.qty * Math.round(Number(r.unit_price) * 100)) / 100; // sen, no float drift
  }
  return [...out.values()];
}

/** Money of these orders: what counts (ORDER_COUNTED) and what doesn't yet, in RM. */
export function splitTotal(orders: Pick<OrderCard, "total" | "counted">[]): { counted: number; held: number } {
  let counted = 0, held = 0; // sen, no float drift
  for (const o of orders) if (o.counted) counted += Math.round(o.total * 100); else held += Math.round(o.total * 100);
  return { counted: counted / 100, held: held / 100 };
}

export type QtyChange = { item: string; before: number; after: number };
/** What the card's Undo button undoes: the order's latest cancel, collected, status step or change that isn't undone yet (#157). */
export type UndoKind = "order_cancelled" | "order_done" | "order_changed" | "order_stage";
export type UndoTarget = { id: number; kind: UndoKind };
export type OrderView = OrderCard & { change: QtyChange[] | null; undo: UndoTarget | null };

/** Per order, the `before` snapshot of its latest change that hasn't been undone. */
async function lastChanges(q: Query, shopId: string): Promise<Map<string, Record<string, unknown>>> {
  const { rows } = await q.query<{ entity_id: string; before: unknown }>(`
    select distinct on (a.entity_id) a.entity_id, a.before
    from activity_log a
    where a.shop_id = $1 and a.entity = 'orders' and a.kind = 'order_changed'
      and not exists (select 1 from activity_log u where u.undoes = a.id)
    order by a.entity_id, a.id desc`, [shopId]);
  return new Map(rows.flatMap((r) => {
    const b = jsonObject(r.before);
    return b ? [[r.entity_id, b] as const] : [];
  }));
}

/** Per order, its latest activity row the seller can undo. Undoing it makes the one before the latest, so the button
 *  steps back one change at a time. A new order is left out: Cancel does that job. */
async function undoTargets(q: Query, shopId: string): Promise<Map<string, UndoTarget>> {
  const { rows } = await q.query<{ entity_id: string; id: number | string; kind: UndoKind }>(`
    select distinct on (a.entity_id) a.entity_id, a.id, a.kind
    from activity_log a
    where a.shop_id = $1 and a.entity = 'orders' and a.kind in ('order_cancelled', 'order_done', 'order_changed', 'order_stage')
      and not exists (select 1 from activity_log u where u.undoes = a.id)
    order by a.entity_id, a.id desc`, [shopId]);
  return new Map(rows.map((r) => [r.entity_id, { id: Number(r.id), kind: r.kind }]));
}

/** Item quantities before → now; only items whose qty moved, A to Z. Null when nothing moved. */
function qtyChange(o: OrderCard, before: Record<string, unknown> | undefined, names: Map<string, string>): QtyChange[] | null {
  if (!before || !Array.isArray(before.lines)) return null;
  const was = new Map<string, number>();
  for (const l of before.lines) {
    const line = jsonObject(l);
    if (typeof line?.item_id === "string") was.set(line.item_id, Number(line.qty) || 0);
  }
  const now = new Map(o.lines.map((l) => [l.itemId, l.qty]));
  const out = [...new Set([...was.keys(), ...now.keys()])]
    .filter((id) => (was.get(id) ?? 0) !== (now.get(id) ?? 0))
    .map((id) => ({ item: names.get(id) ?? "?", before: was.get(id) ?? 0, after: now.get(id) ?? 0 }))
    .sort((a, b) => a.item.localeCompare(b.item));
  return out.length ? out : null;
}

/** Orders page: live orders by pickup, then recently collected or cancelled ones. Each with its last change. */
export async function loadOrders(q: Query, shopId: string, now = new Date()): Promise<{ shop: string; facts: string[]; live: OrderView[]; closed: OrderView[] }> {
  const [live, closed, changes, undos, items, shop] = await Promise.all([
    loadOrderCards(q, shopId, { statuses: LIVE }),
    loadOrderCards(q, shopId, { statuses: ["done", "cancelled"] }),
    lastChanges(q, shopId),
    undoTargets(q, shopId),
    q.query<{ id: string; name: string }>(`select id, name from items where shop_id = $1`, [shopId]),
    q.query<{ name: string; facts: string[] }>(`select name, facts from shops where id = $1`, [shopId]),
  ]);
  const names = new Map(items.rows.map((i) => [i.id, i.name]));
  const view = (o: OrderCard): OrderView =>
    ({ ...o, change: qtyChange(o, changes.get(o.id), names), undo: undos.get(o.id) ?? null });
  const recent = (o: OrderCard) => !o.pickupAt || Date.parse(o.pickupAt) > now.getTime() - CLOSED_FOR_MS;
  return { shop: shop.rows[0]?.name ?? "", facts: shop.rows[0]?.facts ?? [], live: live.map(view), closed: closed.filter(recent).map(view) };
}

/** Cancel or mark collected. Only a live order of this shop goes on to B1; anything else is refused here. */
export async function fixOrder(
  db: Db, shopId: string, orderId: string, kind: "cancel" | "done", fixes: OrderFixes = b1Fixes,
): Promise<FixResult> {
  if (!UUID.test(orderId)) return { ok: false, error: "refused" };
  if ((await loadOrderCards(db, shopId, { ids: [orderId], statuses: LIVE })).length === 0)
    return { ok: false, error: "refused" };
  return runFix(() => (kind === "cancel" ? fixes.cancelOrder : fixes.markDone)(db, shopId, orderId));
}
