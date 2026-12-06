// Deterministic order rules (plain TS, not prompt judgement): create / change / cancel, the
// change-target rule, needs-a-look routing and stock reservation (moves items.stock_qty). Prices always come from the DB.
import { applyCapacity, recheckDay } from "./capacity";
import { offer, suggestItems } from "./suggest";
import { orderOf, stripSummary, textLang } from "./replies";
import { ShopStatus, type AiResult, type NormalizedMessage } from "./schemas";

/** The SQL a caller needs. PGlite satisfies it as is; a server Postgres client needs a thin adapter. */
export type Query = { query<T = any>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> };
export type Db = Query & { transaction<T>(fn: (tx: Query) => Promise<T>): Promise<T> };

export type Item = { id: string; name: string; aliases: string[]; unit: string; price: number; stock_qty: number | null };
export type OpenOrder = {
  id: string; day: string | null; lines: { item_id: string; qty: number }[];
  time?: string | null; status: string; pay_status: string;
};
export type Outcome = {
  status: "processed" | "needs_review";
  order_id: string | null;
  reason: string | null;
  candidate_order_ids: string[];
  items?: string[]; // the unknown, short-of-stock or over-capacity item names
  draft?: string; // replaces the AI draft (fixed "sorry, full" template when over capacity)
};

const REPLACES = /\b(tukar\w*|ganti\w*|change|switch|replace)\b/i; // "tukar jadi", "ganti dengan", "change to"
const LIVE = `status in ('open', 'over_capacity')`; // orders that still hold stock and can be changed
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const wordsOf = (s: string) => norm(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Calendar day in Malaysia time (UTC+8, no DST). */
const myDay = (iso: string) => new Date(Date.parse(iso) + 8 * 3600_000).toISOString().slice(0, 10);

/** Match a name as the customer wrote it to a menu item by name or alias (case/space-insensitive). Never fuzzy. */
export function matchItem(items: Item[], name: string): Item | undefined {
  const n = norm(name);
  return items.find((i) => norm(i.name) === n || i.aliases.some((a) => norm(a) === n));
}

/** Change-target rule: one open order -> it; several -> the only one matching the item and/or day
 *  (or, if none match both, the only one with the item); else candidates. */
export function pickTarget(
  orders: OpenOrder[], hint: { itemId: string | null; day: string | null },
): { id: string } | { candidates: string[] } {
  if (orders.length === 1) return { id: orders[0].id };
  const hasItem = (o: OpenOrder) => !hint.itemId || o.lines.some((l) => l.item_id === hint.itemId);
  const hit = orders.filter((o) => hasItem(o) && (!hint.day || o.day === hint.day));
  if (hit.length === 1 && (hint.itemId || hint.day)) return { id: hit[0].id };
  // the model's day can be slightly off: trust the item alone when exactly one order has it (no ±1-day guessing)
  const byItem = hint.itemId && !hit.length ? orders.filter(hasItem) : [];
  if (byItem.length === 1) return { id: byItem[0].id };
  return { candidates: (hit.length ? hit : orders).map((o) => o.id) };
}

export async function loadItems(q: Query, shopId: string): Promise<Item[]> {
  return (await q.query<Item>(`select id, name, aliases, unit, price::float8 as price, stock_qty from items where shop_id = $1 and active`, [shopId])).rows;
}

export async function openOrders(q: Query, shopId: string, customerId: string): Promise<OpenOrder[]> {
  return (await q.query<OpenOrder>(`
    select o.id, to_char(o.pickup_at at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM-DD') as day,
           nullif(to_char(o.pickup_at at time zone 'Asia/Kuala_Lumpur', 'HH24:MI'), '00:00') as time, o.status, o.pay_status,
           coalesce((select json_agg(json_build_object('item_id', l.item_id, 'qty', l.qty)) from order_lines l where l.order_id = o.id), '[]') as lines
    from orders o where o.shop_id = $1 and o.customer_id = $2 and o.${LIVE} order by o.created_at`,
    [shopId, customerId])).rows;
}

/** Is this question about the customer's own order? shortcut: keyword match, upgrade to an AI flag if real chats miss it. */
export const asksOrderStatus = (text: string | null | undefined) =>
  /\b(order|oder|pesanan|tempahan)\s+(saya|sy|aku|i|kami)\b|\bmy order\b|dah siap|siap (ke|tak|belum)/i.test(text ?? "");

const MS_DAYS = ["Ahad", "Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu"];
const STATUS: Record<string, string> = {
  open: "dalam senarai / confirmed", over_capacity: "menunggu pengesahan kedai / waiting for the shop to confirm",
};
const PAY: Record<string, string> = {
  unpaid: "belum bayar / not paid yet", paid: "sudah bayar / paid", check: "bayaran sedang disemak / payment being checked",
};

/** Status reply built only from DB rows (items, pickup, status, pay_status), never from the AI. */
export async function statusReply(q: Query, shopId: string, customerId: string): Promise<string> {
  const orders = await openOrders(q, shopId, customerId);
  if (!orders.length)
    return "Boleh bagi nama dan order yang dibuat? Kami tak jumpa order terbuka. / Could you share your name and order? We couldn't find an open order.";
  const names = new Map((await loadItems(q, shopId)).map((i) => [i.id, i.name]));
  return orders.map((o) => {
    const what = o.lines.map((l) => `${names.get(l.item_id) ?? "item"} x${l.qty}`).join(", ");
    const when = o.day ? `${MS_DAYS[new Date(`${o.day}T00:00:00Z`).getUTCDay()]} ${o.day}${o.time ? ` ${o.time}` : ""}` : "hari belum ditetapkan / day not set";
    return `Order ${what}, ambil ${when}: ${STATUS[o.status] ?? o.status}, ${PAY[o.pay_status] ?? o.pay_status}.`;
  }).join("\n");
}

/** Does the text name another customer of this shop? Their orders are private, so the seller decides. */
export async function namesOtherCustomer(q: Query, shopId: string, customerId: string, text: string | null | undefined) {
  const said = new Set(wordsOf(text ?? ""));
  if (!said.size) return false;
  const others = (await q.query<{ display_name: string }>(
    `select display_name from customers where shop_id = $1 and id <> $2`, [shopId, customerId])).rows;
  // shortcut: whole-word name match, names under 3 letters ignored; upgrade if real names collide with chat words
  return others.some((c) => { const w = wordsOf(c.display_name); return w.join("").length >= 3 && w.every((x) => said.has(x)); });
}

/** Fixed apology: never the AI's wording, so it can never promise a refund or money. */
export const COMPLAINT_REPLY =
  "Maaf atas masalah ini. Kami akan semak dan hubungi semula secepat mungkin. / Sorry about this. We'll look into it and get back to you soon.";

export const SHOP_FULL_REPLY =
  "Maaf, tempahan untuk hari ini dah penuh. Boleh ambil hari lain? / Sorry, we're full for today. Could you pick another day?";
export const SHOP_CLOSED_REPLY =
  "Maaf, kedai tutup buat masa ini. Kami akan maklumkan bila buka semula. / Sorry, we're closed for now. We'll let you know when we reopen.";

/** Shop status gate for a new order (#140). Closed takes none from today on; full takes none for today. A missing pickup
 *  counts as today; a past pickup (an old imported chat) passes, since the status is about now. */
export async function shopShut(q: Query, shopId: string, pickup: string | null): Promise<"shop_full" | "shop_closed" | null> {
  const s = (await q.query<{ status: ShopStatus }>(`select status from shops where id = $1`, [shopId])).rows[0]?.status;
  if (s !== "full" && s !== "closed") return null;
  const day = pickup ? myDay(pickup) : null;
  const today = myDay(new Date().toISOString());
  if (day && day < today) return null;
  if (s === "closed") return "shop_closed";
  return day === null || day === today ? "shop_full" : null;
}

/** The seller's Buka / Penuh / Tutup toggle (#140). Only the shop's owner can set it. */
export async function setShopStatus(q: Query, ownerUserId: string, shopId: string, status: ShopStatus): Promise<boolean> {
  const r = await q.query(`update shops set status = $3 where id = $1 and owner_user_id = $2 returning id`,
    [shopId, ownerUserId, ShopStatus.parse(status)]);
  return r.rows.length > 0;
}

/** A complaint always needs the seller: link the customer's latest non-cancelled order, log it, fixed apology draft. */
export async function complaint(q: Query, shopId: string, customerId: string, messageId: string): Promise<Outcome> {
  const latest = (await q.query<{ id: string }>(`
    select id from orders where shop_id = $1 and customer_id = $2 and status <> 'cancelled'
    order by created_at desc, pickup_at desc nulls last limit 1`, [shopId, customerId])).rows[0];
  const ids = latest ? [latest.id] : [];
  await q.query(`insert into activity_log (shop_id, actor, kind, entity, entity_id, before, after)
                 values ($1, 'ai', 'complaint_received', 'messages', $2, null, $3::text::jsonb)`,
    [shopId, messageId, JSON.stringify({ candidate_order_ids: ids })]);
  return { status: "needs_review", order_id: null, reason: "complaint", candidate_order_ids: ids, draft: COMPLAINT_REPLY };
}

/** Safe reply when the AI's draft quotes a price or date the DB doesn't have: no figures, so it can't misquote (P28). */
export const DRAFT_FALLBACK =
  "Terima kasih! Kami semak dulu dan balas sekejap lagi ya. / Thanks! We'll check and get back to you shortly.";

/** What a draft may quote: each active menu item's own price (`items`, by name or alias; `ordered`: other unit prices this
 *  customer's orders hold for it, #206), amounts it may quote on their own (`prices`: this customer's order totals), and
 *  the 8 `weekDays` dates. */
export type Grounding = { prices: number[]; items?: { names: string[]; price: number; ordered?: number[] }[]; dates?: string[] };

const sen = (n: number) => Math.round(n * 100);

/** BM and EN month names and short forms, lower-case, to month number. */
const MONTHS = new Map<string, number>(
  [["jan", "januari", "january"], ["feb", "februari", "february"], ["mac", "mar", "march"], ["apr", "april"],
   ["mei", "may"], ["jun", "june"], ["jul", "julai", "july"], ["ogos", "aug", "august"],
   ["sep", "sept", "september"], ["okt", "oct", "oktober", "october"], ["nov", "november"], ["dis", "dec", "disember", "december"]]
    .flatMap((names, i) => names.map((n): [string, number] => [n, i + 1])));

/** Every amount ("RM x", "x ringgit") and numeric date in the draft must be grounded, else the fallback replaces it and the
 *  seller reviews. Strict whitelist: an amount passes only in one of two shapes, with only spaces or `: - = ( @` between:
 *  - "<item name or alias> RM<price>", the longest name ending there ("seri muka pandan"), at that item's DB price;
 *    one connector word may sit between them ("karipap ialah RM8"): ialah, adalah, is, cuma, hanya, only; the name must
 *    start the draft, follow punctuation, or follow one filler word ("nak", "kak", "harga"...) or a quantity ("3 helai kemeja RM25": still the unit price);
 *  - "jumlah|total|semua RM<x>", at one of this customer's order totals.
 *  Anything else ("RM12 untuk seri muka", "Harga RM10", "kuih bahulu RM10") goes to review: the safe side.
 *  Pure, so the eval and P33 reuse it. shortcut: dates read as 2026-12-05, 5/12 or "5 Disember|Dis|Dec" (BM/EN months,
 *  day first); "Disember 5" or "5hb" aren't checked, add them if drafts start writing dates that way. */
export function checkDraft(draft: string, allowed: Grounding): { draft: string; reason: "ungrounded_draft" | null } {
  const totals = new Set(allowed.prices.map(sen));
  const names = (allowed.items ?? []).flatMap((it) => {
    const prices = new Set([it.price, ...(it.ordered ?? [])].map(sen));
    return it.names.map((n) => ({ n: n.toLowerCase(), prices }));
  });
  const amounts = [
    ...[...draft.matchAll(/\bRM\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?/gi)].map((m) => ({ i: m.index, v: m[1].replace(/,/g, "") + (m[2] ?? "") })),
    ...[...draft.matchAll(/\b(\d+(?:\.\d{1,2})?)\s*ringgit\b/gi)].map((m) => ({ i: m.index, v: m[1] })),
  ];
  const amountsOk = amounts.every(({ i, v: raw }) => {
    const v = sen(Number(raw));
    const head = draft.slice(0, i).replace(/[\s:\-=(@]*$/, "").toLowerCase();
    if (/(?<![\p{L}\d])(?:jumlah|total|semua)$/u.test(head)) return totals.has(v);
    const name = head.replace(/(?<![\p{L}\d])(?:ialah|adalah|is|cuma|hanya|only)$/u, "").replace(/[\s:\-=(@]*$/, "");
    // the name starts the draft, follows punctuation, or follows one known word: "kek lapis RM10" is an off-menu item
    const ends = names.filter((x) => name.endsWith(x.n) &&
      /(?:^|[.,!?:;\n]|(?<![\p{L}\d])(?:harga|price|ada|kak|akak|sis|bro|abang|ya|ye|yer|ok|okay|for|nak|mahu|mau|ambil|order|beli|boleh|dah|the|a|satu)\s|(?<![\p{L}\d.,])\d+\s+(?:(?:helai|kotak|pek|biji|pcs|keping|bekas|balang|botol|unit|set|pasang)\s+)?)\s*$/u.test(name.slice(0, name.length - x.n.length)));
    const len = Math.max(0, ...ends.map((x) => x.n.length));
    const tied = ends.filter((x) => x.n.length === len);
    return tied.length > 0 && tied.every((x) => x.prices.has(v)); // two items sharing an alias: only a price both have
  });
  const days = (allowed.dates ?? []).map((d) => d.slice(0, 10)); // weekDays entries start with YYYY-MM-DD
  const dayMonth = new Set(days.map((d) => `${+d.slice(8, 10)}/${+d.slice(5, 7)}`));
  const isoOk = (draft.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? []).every((d) => days.includes(d));
  // "1/2 kotak" also reads as a date and goes to review: the safe side
  const dmOk = [...draft.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b/g)].every((m) => dayMonth.has(`${+m[1]}/${+m[2]}`));
  const wordOk = [...draft.matchAll(/(?<![\p{L}\d])(\d{1,2})\s*(\p{L}+)/gu)].every((m) => {
    const month = MONTHS.get(m[2].toLowerCase());
    return month === undefined || dayMonth.has(`${+m[1]}/${month}`);
  });
  return amountsOk && isoOk && dmOk && wordOk ? { draft, reason: null } : { draft: DRAFT_FALLBACK, reason: "ungrounded_draft" };
}

/** The seller's approved replies (P33): `reply_sent` rows point at the sent reply, whose `reply_to` is the incoming message.
 *  Up to k pairs from this shop whose incoming text is most like `text` (trigram similarity above 0.2), best first. */
export async function similarReplies(q: Query, shopId: string, text: string, k = 3) {
  const run = async (tx: Query) => {
    // only `%` uses the GIN trigram index; its threshold is a setting, local to this transaction (safe on a pooled client)
    await tx.query(`select set_config('pg_trgm.similarity_threshold', '0.2', true)`);
    return (await tx.query<{ incoming: string; reply: string }>(`
      select m.text as incoming, r.text as reply from activity_log a
      join messages r on r.id = a.entity_id and r.shop_id = $1
      join messages m on m.id = r.reply_to and m.shop_id = $1
      where a.shop_id = $1 and a.kind = 'reply_sent' and a.entity = 'messages' and r.text is not null and m.text % $2
      order by similarity(m.text, $2) desc, a.id desc limit $3`, [shopId, text, k])).rows
      // a "we'll check" fallback would teach the model to stall; the DB summary lines it would copy (board #1)
      .filter((r) => !r.reply.startsWith(DRAFT_FALLBACK)).map((r) => ({ ...r, reply: stripSummary(r.reply) }));
  };
  return "transaction" in q ? (q as Db).transaction(run) : run(q); // inside a caller's transaction the setting lasts until it ends
}

/** Drop messages already stored with the same channel, sender, text and sent time: re-importing a file adds nothing. */
export async function unseen(q: Query, shopId: string, messages: NormalizedMessage[]): Promise<NormalizedMessage[]> {
  const out: NormalizedMessage[] = [];
  for (const m of messages) {
    const { rows } = await q.query(`
      select 1 from messages m join customers c on c.id = m.customer_id
      where m.shop_id = $1 and m.direction = 'in' and m.channel = $2 and c.channel_ref = $3
        and m.text is not distinct from $4 and m.sent_at = $5 limit 1`,
      [shopId, m.channel, m.sender ?? "unknown", m.text ?? null, m.sent_at]);
    if (rows.length === 0) out.push(m);
  }
  return out;
}

/** Resolve (or create) the customer and store the incoming message as `new`. */
export async function saveIncoming(q: Query, shopId: string, m: NormalizedMessage) {
  const ref = m.sender ?? "unknown"; // shortcut: sender-less messages share one customer; adapters should always set sender
  const c = await q.query<{ id: string }>(`
    insert into customers (shop_id, display_name, channel, channel_ref) values ($1, $2, $3, $2)
    on conflict (shop_id, channel, channel_ref) do update set display_name = customers.display_name returning id`,
    [shopId, ref, m.channel]);
  const customerId = c.rows[0].id;
  const msg = await q.query<{ id: string }>(`
    insert into messages (shop_id, customer_id, direction, channel, text, image_path, sent_at)
    values ($1, $2, 'in', $3, $4, $5, $6) returning id`,
    [shopId, customerId, m.channel, m.text ?? null, m.image ?? null, m.sent_at]);
  return { customerId, messageId: msg.rows[0].id };
}

/** Record the result on the message; a processed message with a draft gets an outgoing `draft` reply (sent only on the seller's tap). */
export async function finishMessage(
  q: Query, messageId: string, status: string, ai: AiResult | null, json: Record<string, unknown>,
) {
  await q.query(`update messages set status = $2, label = $3, label_by = $4, ai_json = $5::text::jsonb where id = $1`,
    [messageId, status, ai?.label ?? null, ai ? "ai" : null, JSON.stringify(json)]);
  // a complaint or an ungrounded draft needs a look but still gets its fixed safe draft (sent only on the seller's tap)
  const fixed = ai?.label === "complaint" || json.reason === "ungrounded_draft";
  if ((status === "processed" || fixed) && ai?.draft) await addDraft(q, messageId, ai.draft);
}

/**
 * Live accuracy over the last `days` (P31): incoming messages the AI labelled, how many of those the seller relabelled,
 * and AI-created orders the seller changed or cancelled. Simulator messages and undone seller rows are never counted.
 * AI labels are not in activity_log, so `labelled` reads messages: ai_json keeps the AI's label after a relabel.
 */
export async function aiAccuracy(q: Query, shopId: string, days = 7) {
  const { rows } = await q.query<{ labelled: number; relabelled: number; fixed_orders: number }>(`
    with ai as (
      select id from messages where shop_id = $1 and direction = 'in' and channel <> 'simulator'
        and created_at > now() - make_interval(days => $2::int)
        and (label_by = 'ai' or ai_json->'ai'->>'label' is not null))
    select (select count(*) from ai)::int as labelled,
      (select count(distinct a.entity_id) from activity_log a join ai on ai.id = a.entity_id
        where a.shop_id = $1 and a.actor = 'seller' and a.kind = 'label_changed'
          and not exists (select 1 from activity_log u where u.undoes = a.id))::int as relabelled,
      -- a seller cancel of an AI order counts as a correction (proxy: the app has no seller order edit yet)
      (select count(distinct a.entity_id) from activity_log a
        where a.shop_id = $1 and a.actor = 'seller' and a.kind in ('order_changed', 'order_cancelled') and a.entity = 'orders'
          and a.created_at > now() - make_interval(days => $2::int)
          and not exists (select 1 from activity_log u where u.undoes = a.id)
          and exists (select 1 from activity_log c where c.shop_id = $1 and c.entity_id = a.entity_id
                        and c.kind = 'order_created' and c.actor = 'ai'))::int as fixed_orders`, [shopId, days]);
  return rows[0];
}

/** Outgoing `draft` reply to a message; sent only on the seller's tap. */
const addDraft = (q: Query, messageId: string, text: string) => q.query(`
  insert into messages (shop_id, customer_id, direction, channel, text, sent_at, status, reply_to)
  select shop_id, customer_id, 'out', channel, $2, now(), 'draft', id from messages where id = $1`, [messageId, text]);

const shopLang = async (q: Query, shopId: string) =>
  (await q.query<{ language: string }>(`select language from shops where id = $1`, [shopId])).rows[0]?.language === "en" ? "en" : "ms";

/** "Maaf, X tiada dalam menu kami. Yang ada: …" in the customer's language: every item they can order now (active, in
 *  stock), the name closest to X first, DB prices as "Karipap (RM8.00) / box" so a later price edit reprices the draft.
 *  Null when nothing can be ordered. `names` empty: the item is unnamed ("that item"). */
export async function notOnMenu(q: Query, shopId: string, names: string[], lang: "ms" | "en"): Promise<string | null> {
  const items = (await q.query<{ name: string; unit: string; price: number }>(`
    select name, unit, price::float8 as price from items
    where shop_id = $1 and active and (stock_qty is null or stock_qty > 0)
    order by similarity(lower(name), lower($2)) desc, name limit 6`, [shopId, names.join(" ")])).rows;
  if (!items.length) return null;
  const list = items.map((i) => `${i.name} (RM${i.price.toFixed(2)}) / ${i.unit}`).join(", ");
  const x = names.join(", ");
  return lang === "en"
    ? `Sorry, ${x || "that item"} isn't on our menu. We have: ${list}. Which would you like to order?`
    : `Maaf, ${x || "item itu"} tiada dalam menu kami. Yang ada: ${list}. Nak order yang mana?`;
}

/** A change or cancel makes the customer's waiting drafts about that order stale (B2): close them, never rewrite them. */
async function supersedeDrafts(q: Query, shopId: string, customerId: string, orderId: string) {
  const { rows } = await q.query<{ id: string; reply_to: string; label: string | null; created_at: string }>(`
    select d.id, m.id as reply_to, m.label, d.created_at::text as created_at
    from messages d join messages m on m.id = d.reply_to
    where d.shop_id = $1 and d.customer_id = $2 and d.direction = 'out' and d.status = 'draft' and m.label in ('order', 'change')`,
  [shopId, customerId]);
  for (const r of rows) {
    if (await orderOf(q, shopId, { id: r.reply_to, label: r.label, customer_id: customerId }, r.created_at) !== orderId) continue;
    await q.query(`update messages set status = 'discarded' where id = $1`, [r.id]);
    await q.query(`insert into activity_log (shop_id, actor, kind, entity, entity_id, before, after)
      values ($1, 'ai', 'reply_superseded', 'messages', $2, '{"status":"draft"}', $3::text::jsonb)`,
    [shopId, r.id, JSON.stringify({ status: "discarded", order_id: orderId })]);
  }
}

/** SQL for an order + lines snapshot; `p` is the placeholder holding the order id. */
const SNAPSHOT = (p: string) => `(select to_jsonb(o) || jsonb_build_object('lines',
  coalesce((select jsonb_agg(to_jsonb(l) order by l.item_id) from order_lines l where l.order_id = o.id), '[]'))
  from orders o where o.id = ${p})`;
const snapshot = async (q: Query, orderId: string) =>
  (await q.query<{ s: unknown }>(`select ${SNAPSHOT("$1")} as s`, [orderId])).rows[0].s;
const log = (q: Query, shopId: string, kind: string, orderId: string, before: unknown) =>
  q.query(`insert into activity_log (shop_id, actor, kind, entity, entity_id, before, after)
           values ($1, 'ai', $2, 'orders', $3, $4::text::jsonb, ${SNAPSHOT("$3")})`,
    [shopId, kind, orderId, before === null ? null : JSON.stringify(before)]);

// Stock: items.stock_qty is what is LEFT after live orders (seed meaning, and dayPlan reads it so).
// Every order write therefore moves stock_qty by what the order holds after minus before.

/** Qty per item an order holds out of stock (a cancelled order holds none; done keeps its deduction). */
export async function held(q: Query, orderId: string): Promise<Map<string, number>> {
  const { rows } = await q.query<{ item_id: string; qty: number }>(`
    select l.item_id, l.qty from order_lines l join orders o on o.id = l.order_id
    where o.id = $1 and o.status <> 'cancelled'`, [orderId]);
  return new Map(rows.map((r) => [r.item_id, r.qty]));
}

/** Thrown when a stock-tracked item has less left than an order write needs; the caller's transaction rolls back. */
export class OutOfStock extends Error {
  names: string[];
  constructor(names: string[]) { super(`not enough stock: ${names.join(", ")}`); this.names = names; }
}

/** Take the order's new holding out of stock_qty and give back what it held before (`before` from `held`).
 *  Taking is guarded (`stock_qty >= d`) so concurrent writers can't drive stock negative. */
export async function moveStock(q: Query, orderId: string, before: Map<string, number>) {
  const after = await held(q, orderId);
  const short: string[] = [];
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const d = (after.get(id) ?? 0) - (before.get(id) ?? 0);
    if (!d) continue;
    const r = await q.query(`update items set stock_qty = stock_qty - $2 where id = $1 and stock_qty is not null${
      d > 0 ? " and stock_qty >= $2" : ""} returning id`, [id, d]);
    if (d > 0 && !r.rows.length)
      short.push(...(await q.query<{ name: string }>(`select name from items where id = $1 and stock_qty is not null`, [id])).rows.map((x) => x.name));
  }
  if (short.length) throw new OutOfStock(short);
}

/** Names of stock-tracked items whose wanted qty exceeds what is left plus what this order already holds. */
function shortOfStock(items: Item[], want: Map<string, number>, holds: Map<string, number> = new Map()) {
  // fast path only: moveStock's guarded update is what actually stops a concurrent oversell
  return items.filter((i) => i.stock_qty !== null && want.has(i.id) && want.get(i.id)! - (holds.get(i.id) ?? 0) > i.stock_qty)
    .map((i) => i.name);
}

/** Apply a validated AI result to the customer's orders. Run inside one transaction.
 *  `targetId`: a change/cancel goes to this order (the seller picked it) instead of `pickTarget`. */
export async function applyAi(
  q: Query, shopId: string, customerId: string, messageId: string, ai: AiResult, targetId?: string, text?: string | null,
): Promise<Outcome> {
  const done = (order_id: string | null): Outcome => ({ status: "processed", order_id, reason: null, candidate_order_ids: [] });
  const review = (reason: string, extra: Partial<Outcome> = {}): Outcome =>
    ({ status: "needs_review", order_id: null, reason, candidate_order_ids: [], ...extra });

  const items = await loadItems(q, shopId);
  const idsOf = (names: string[]) => items.filter((i) => names.includes(i.name)).map((i) => i.id);
  // over capacity: the fixed "sorry, full" template plus up to 2 not-full alternatives for that day
  const full = async (o: Outcome, c: { items: string[]; draft: string | null }): Promise<Outcome> => {
    if (!c.draft) return o;
    const day = (await q.query<{ p: string | null }>(`select pickup_at::text as p from orders where id = $1`, [o.order_id])).rows[0]?.p ?? null;
    return { ...o, items: c.items, draft: c.draft + offer(await suggestItems(q, shopId, customerId, idsOf(c.items), day)) };
  };
  // unknown / short of stock: needs a look, but the seller gets a ready draft that offers something else
  const sorry = async (reason: "unknown_item" | "not_enough_stock", names: string[], extra: Partial<Outcome> = {}) => {
    if (reason === "unknown_item") {
      const d = await notOnMenu(q, shopId, names, textLang(text ?? "") ?? await shopLang(q, shopId));
      if (d) await addDraft(q, messageId, d);
      return review(reason, { items: names, ...extra });
    }
    const s = await suggestItems(q, shopId, customerId, idsOf(names), ai.pickup);
    if (s.length) await addDraft(q, messageId,
      `Maaf, ${names.join(", ")} tak cukup stok. / Sorry, not enough ${names.join(", ")} in stock.` + offer(s));
    return review(reason, { items: names, ...extra });
  };

  if (ai.confidence < 0.7) return review("low_confidence");
  if (ai.label !== "order" && ai.label !== "change" && ai.label !== "cancel") return done(null);

  const unknown = ai.lines.map((l) => l.item).filter((n) => !matchItem(items, n));
  if (unknown.length) return sorry("unknown_item", unknown);
  const lines = ai.lines.map((l) => ({ item: matchItem(items, l.item)!, qty: l.qty }));
  // the model can map an off-menu item onto a menu one ("bahulu" -> Kuih lapis): a new order's items must be in the text
  const said = new Set(wordsOf(text ?? ""));
  const named = (i: Item) => [i.name, ...i.aliases].some((a) => wordsOf(a).every((w) => said.has(w)));
  if (ai.label === "order" && text && lines.some((l) => !named(l.item))) return sorry("unknown_item", []);

  if (ai.label === "order") {
    if (!lines.length) return review("no_items");
    const shut = await shopShut(q, shopId, ai.pickup);
    if (shut) {
      await addDraft(q, messageId, shut === "shop_full" ? SHOP_FULL_REPLY : SHOP_CLOSED_REPLY);
      return review(shut);
    }
    const want = new Map<string, number>();
    for (const l of lines) want.set(l.item.id, (want.get(l.item.id) ?? 0) + l.qty);
    const short = shortOfStock(items, want);
    if (short.length) return sorry("not_enough_stock", short);
    const o = await q.query<{ id: string }>(`
      insert into orders (shop_id, customer_id, pickup_at, payment_method, source_message_id)
      values ($1, $2, $3, $4, $5) returning id`, [shopId, customerId, ai.pickup, ai.payment_method, messageId]);
    const id = o.rows[0].id;
    for (const [itemId, qty] of want)
      await q.query(`insert into order_lines (order_id, item_id, qty, unit_price) select $1, id, $3, price from items where id = $2`,
        [id, itemId, qty]);
    await moveStock(q, id, new Map());
    const cap = await applyCapacity(q, id);
    await log(q, shopId, "order_created", id, null);
    // no pickup: the order exists (kept out of the plan by dayPlan) but the seller must ask for a date
    if (!ai.pickup) return review("no_pickup", { order_id: id });
    if (cap.draft) return full(done(id), cap);
    // repeat customer: the confirmation may add one "nak tambah X?" line
    const repeat = (await q.query(`select 1 from orders where customer_id = $1 and id <> $2 and status <> 'cancelled' limit 1`,
      [customerId, id])).rows.length;
    // never offer what the customer already has in a live order (U2); one language, the shop's
    const has = (await q.query<{ item_id: string }>(`select distinct l.item_id from order_lines l join orders o on o.id = l.order_id
      where o.customer_id = $1 and o.status in ('open', 'over_capacity')`, [customerId])).rows.map((r) => r.item_id);
    const [add] = repeat && ai.draft ? await suggestItems(q, shopId, customerId, has, ai.pickup) : [];
    const more = add && `${(await shopLang(q, shopId)) === "en" ? "Add" : "Nak tambah"} ${add.name} (RM${add.price.toFixed(2)})?`;
    return more ? { ...done(id), draft: `${ai.draft}\n${more}` } : done(id);
  }

  // change / cancel: find the target order deterministically
  const hintName = ai.change?.target.item ?? ai.lines[0]?.item ?? null;
  const hintItem = hintName ? matchItem(items, hintName) : undefined;
  if (hintName && !hintItem) return sorry("unknown_item", [hintName]);
  const hintPickup = ai.change?.target.pickup ?? null;
  // lock the customer's live orders before reading their lines, so two concurrent changes can't lose an update (#8)
  await q.query(`select id from orders where shop_id = $1 and customer_id = $2 and ${LIVE} order by id for update`, [shopId, customerId]);
  const orders = await openOrders(q, shopId, customerId);
  // the seller's pick was closed (cancelled/done) since they saw it: say so, not "no open order" (#93)
  if (targetId && !orders.some((o) => o.id === targetId)) return review("target_closed");
  const t = targetId ? { id: targetId } : pickTarget(orders, { itemId: hintItem?.id ?? null, day: hintPickup && myDay(hintPickup) });
  if (!("id" in t)) return review(t.candidates.length ? "ambiguous_order" : "no_open_order", { candidate_order_ids: t.candidates });
  const target = orders.find((o) => o.id === t.id)!;
  const before = await snapshot(q, t.id);
  const holds = await held(q, t.id);
  const ask = (reason: string) => review(reason, { candidate_order_ids: [t.id] });
  // a cancel's draft says plainly what was cancelled, in the shop's language (B2)
  const cancelled = async (ids: string[]): Promise<Outcome> => {
    await supersedeDrafts(q, shopId, customerId, t.id);
    const names = items.filter((i) => ids.includes(i.id)).map((i) => i.name).join(", ");
    return { ...done(t.id), draft: (await shopLang(q, shopId)) === "en"
      ? `OK, your order for ${names} is cancelled.` : `Baik, order ${names} dah dibatalkan ye.` };
  };

  // "cancel order lapis tadi": a named item drops only that item (#208); the whole order goes when nothing else is in it
  const namedIds = lines.length ? lines.map((l) => l.item.id) : hintItem ? [hintItem.id] : [];
  if (ai.label === "cancel" && (!namedIds.length || target.lines.every((l) => namedIds.includes(l.item_id)))) {
    await q.query(`update orders set status = 'cancelled' where id = $1`, [t.id]);
    await moveStock(q, t.id, holds); // releases its reserved stock
    await recheckDay(q, t.id);
    await log(q, shopId, "order_cancelled", t.id, before);
    return cancelled(target.lines.map((l) => l.item_id));
  }

  const op = ai.label === "cancel" ? "remove_item" : ai.change?.op;
  if (op === "set_qty" || op === "add_item") {
    if (!lines.length) return ask("no_items");
    // "tukar jadi 4 kotak lapis" to a new item replaces the order's one item (#208); with several items it is unclear which
    const replace = REPLACES.test(text ?? "") && lines.some((l) => !target.lines.some((t) => t.item_id === l.item.id));
    if (replace && target.lines.length > 1) return ask("unclear_change");
    const want = new Map(replace ? [] : target.lines.map((l) => [l.item_id, l.qty]));
    for (const l of lines) want.set(l.item.id, (op === "add_item" ? (want.get(l.item.id) ?? 0) : 0) + l.qty);
    const short = shortOfStock(items, new Map(lines.map((l) => [l.item.id, want.get(l.item.id)!])), holds);
    if (short.length) return sorry("not_enough_stock", short, { candidate_order_ids: [t.id] });
    for (const l of lines) // existing lines keep the price agreed at order time; new lines take today's price
      await q.query(`
        insert into order_lines (order_id, item_id, qty, unit_price) select $1, id, $3, price from items where id = $2
        on conflict (order_id, item_id) do update set qty = excluded.qty`, [t.id, l.item.id, want.get(l.item.id)]);
    if (replace) await q.query(`delete from order_lines where order_id = $1 and item_id <> all($2::uuid[])`, [t.id, [...want.keys()]]);
  } else if (op === "remove_item") {
    const drop = new Set(namedIds);
    if (!drop.size) return ask("no_items");
    if ([...drop].some((id) => !target.lines.some((l) => l.item_id === id))) return ask("unclear_change"); // not in this order
    if (target.lines.every((l) => drop.has(l.item_id))) return ask("would_empty_order");
    await q.query(`delete from order_lines where order_id = $1 and item_id = any($2::uuid[])`, [t.id, [...drop]]);
  } else if (op === "set_pickup") {
    if (!ai.pickup) return ask("no_pickup");
    await q.query(`update orders set pickup_at = $2 where id = $1`, [t.id, ai.pickup]);
  } else if (op === "set_payment") {
    if (!ai.payment_method) return ask("no_payment_method");
    await q.query(`update orders set payment_method = $2 where id = $1`, [t.id, ai.payment_method]);
  } else {
    return ask("unclear_change");
  }
  await q.query(`update orders set changed = true where id = $1`, [t.id]);
  await moveStock(q, t.id, holds);
  const cap = await applyCapacity(q, t.id);
  await recheckDay(q, t.id); // a reduce frees room for the day's waiting orders
  await log(q, shopId, "order_changed", t.id, before);
  if (ai.label === "cancel") return cancelled(namedIds);
  await supersedeDrafts(q, shopId, customerId, t.id);
  return full(done(t.id), cap);
}
