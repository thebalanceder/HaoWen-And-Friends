// P08 Draft replies. The AI writes the words; every price and date the customer sees is filled from the DB
// at the moment the draft is shown, so a price edited in Settings shows in drafts already waiting.
// An order's own lines keep the price it was placed at (order_lines.unit_price, #206).
// Nothing here sends anything: approve only records that the seller sent it (copy + wa.me happen on her phone).
// Telegram customers are the exception: approveReply in channels/telegram.ts sends through the bot.
import type { Query } from "./orders";
import { trackUrl } from "./track";

type Lang = "ms" | "en";
type PricedItem = { name: string; aliases: string[]; unit: string; price: number };

export type Draft = {
  id: string;
  customerId: string;
  customer: string;
  phone: string | null; // for wa.me; null when unknown
  text: string; // the draft with DB prices and dates filled in
  question: string | null; // the customer's message it answers
  simulated: boolean; // simulator message: labelled in the UI, never counted
  telegram: boolean; // Approve sends it through the bot
};

export type ReplyResult = { ok: true } | { ok: false; error: "gone" | "empty" };

const money = (n: number) => `RM${n.toFixed(2)}`;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordsOf = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const EN_WORDS = new Set("i want the please can order for tomorrow thanks thank you my is how much have would like pick up what when cancel yes hi hello do we our to and of an any".split(" "));
const MS_WORDS = new Set("nak saya boleh tak ada ye ya esok terima kasih berapa harga untuk dan kak sis dah mahu beli ambil batal tolong satu dua tiga ni tu je lagi pagi petang malam".split(" "));
/** The language a customer wrote in, by common words; null when it can't tell (the caller falls back to the shop's). */
export function textLang(text: string): Lang | null {
  const words = wordsOf(text);
  const en = words.filter((w) => EN_WORDS.has(w)).length;
  const ms = words.filter((w) => MS_WORDS.has(w)).length;
  return en > ms ? "en" : ms > en ? "ms" : null;
}

/** wa.me link to the customer with the reply filled in; null without a usable number. */
export function waLink(phone: string | null | undefined, text: string): string | null {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `6${digits}`; // local Malaysian 01x… → 601x…
  if (digits.length < 10 || digits.length > 15) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** "Karipap (RM8.00)" quoted in a draft (B1's offer / add-on lines) → today's price for that item. */
export function repriceMentions(text: string, items: PricedItem[]): string {
  return items.reduce((t, i) => t.replace(
    new RegExp(`(?<![\\p{L}\\p{N}])(${escape(i.name)}) \\(RM\\d+(?:\\.\\d+)?\\)`, "giu"),
    (_, name: string) => `${name} (${money(i.price)})`), text);
}

const WORDS = {
  ms: { total: "Jumlah", pickup: "Ambil", noPickup: "hari belum tetap", track: "Jejak", locale: "ms-MY" },
  en: { total: "Total", pickup: "Pickup", noPickup: "day not set", track: "Track", locale: "en-MY" },
} as const;

/** Pickup as drafts write it: "Isn, 7 Dis, 7:00 PG". Also the Telegram bot's order acknowledgement. */
export function pickupText(iso: string, lang: Lang): string {
  const d = new Date(iso);
  const opts = { timeZone: "Asia/Kuala_Lumpur" } as const;
  const date = d.toLocaleDateString(WORDS[lang].locale, { ...opts, weekday: "short", day: "numeric", month: "short" });
  const time = d.toLocaleTimeString(WORDS[lang].locale, { ...opts, hour: "numeric", minute: "2-digit" });
  return d.toLocaleTimeString("en-GB", opts).startsWith("00:00") ? date : `${date}, ${time}`; // 00:00 = day only (tidyPickup)
}

/** "2 × Seri muka (kotak) = RM24.00" per line, then "Jumlah RM24.00 · Ambil Sab, 5 Dis, 10:00 PG", then the order's /track link. */
async function orderSummary(q: Query, orderId: string, lang: Lang): Promise<string | null> {
  const lines = (await q.query<{ name: string; unit: string; price: string; qty: number; pickup_at: string | null; token: string }>(`
    select i.name, i.unit, l.unit_price as price, l.qty, o.pickup_at::text as pickup_at, o.track_token::text as token
    from orders o join order_lines l on l.order_id = o.id join items i on i.id = l.item_id
    where o.id = $1 and o.status = 'open' order by i.name`, [orderId])).rows; // #192: an over-capacity draft says "full", no total
  if (!lines.length) return null;
  const w = WORDS[lang];
  const total = lines.reduce((s, l) => s + Number(l.price) * l.qty, 0);
  const when = lines[0].pickup_at ? pickupText(lines[0].pickup_at, lang) : w.noPickup;
  return [
    ...lines.map((l) => `${l.qty} × ${l.name}${l.unit === "unit" ? "" : ` (${l.unit})`} = ${money(Number(l.price) * l.qty)}`),
    `${w.total} ${money(total)} · ${w.pickup} ${when}`,
    `${w.track}: ${trackUrl(lines[0].token)}`,
  ].join("\n");
}

const SUMMARY_LINE = /^\s*(?:\d+\s*[×x]\s*.+=\s*RM\s*[\d.,]+|(?:Jumlah|Total)\s+RM\s*[\d.,]+\s*·.*|(?:Jejak|Track):?\s*\S+\/track\/\S+)\s*$/i;
/** Drop orderSummary-shaped lines. The DB adds them when a draft is shown, so an approved reply carries them and the
 *  model copies them from it (board #1: "2 × Karipap (bungkus) = RM18.00" failed checkDraft -> Needs a look). */
export const stripSummary = (text: string) => text.split("\n").filter((l) => !SUMMARY_LINE.test(l)).join("\n").trim();

/** The order a reply is about: the one its message created, or the one its change was made to. */
export async function orderOf(q: Query, shopId: string, m: { id: string; label: string | null; customer_id: string }, draftAt: string) {
  if (m.label === "order")
    return (await q.query<{ id: string }>(`select id from orders where source_message_id = $1 and shop_id = $2`, [m.id, shopId])).rows[0]?.id ?? null;
  if (m.label === "change") // shortcut: the customer's latest change logged by the time the draft was written
    return (await q.query<{ id: string }>(`
      select a.entity_id as id from activity_log a join orders o on o.id = a.entity_id
      where a.entity = 'orders' and a.kind = 'order_changed' and o.customer_id = $1 and a.created_at <= $2 and o.shop_id = $3
      order by a.created_at desc, a.id desc limit 1`, [m.customer_id, draftAt, shopId])).rows[0]?.id ?? null;
  return null;
}

/** The "nak tambah X?" line orders.ts adds to a repeat customer's confirmation (older drafts end in "/ Add X?"). */
const UPSELL = /^(?:Nak tambah|Add) .+ \(RM\d+(?:\.\d+)?\)\?/;

const ASKS_PRICE = /(^|[^\p{L}])(harga|berapa|brp|price|how much|rm)([^\p{L}]|$)/iu;

/** Price lines for the menu items a price question names, e.g. "Karipap RM8.00 / 10 pcs". */
function priceLines(question: string, items: PricedItem[], text: string): string | null {
  if (!ASKS_PRICE.test(question)) return null;
  const said = new Set(wordsOf(question));
  const named = items.filter((i) => [i.name, ...i.aliases].some((a) => wordsOf(a).every((w) => said.has(w)))
    && !text.toLowerCase().includes(`${i.name.toLowerCase()} (rm`));
  return named.length ? named.map((i) => `${i.name} ${money(i.price)} / ${i.unit}`).join("\n") : null;
}

/** Drafts waiting on the seller's tap, oldest first, with prices and dates filled from the DB. */
/** SQL for incoming message `m`: the AI couldn't settle it and it waits for the seller (Needs a look). Once she has sent
 *  her reply to a message that made an order, that order counts (ORDER_IN_REVIEW in plan.ts), so the message leaves
 *  Needs a look too: the list and the "waiting for review, not counted" banner are one set (N2, run 6). */
export const needsLook = (m: string) => `(${m}.direction = 'in' and ${m}.status in ('needs_review', 'ai_paused') and not (
  exists (select 1 from orders lo where lo.source_message_id = ${m}.id)
  and exists (select 1 from messages lr where lr.reply_to = ${m}.id and lr.status = 'sent')))`;

/** needsLook for messages aliased `d`. */
export const NEEDS_LOOK = needsLook("d");

/** SQL, messages aliased `d`: a draft waiting for approval. A draft answering a Needs-a-look message is left out:
 *  that message is the one place the seller handles it (U4), so each pending thing is counted once (U5). */
export const DRAFT_WAITING = `(d.direction = 'out' and d.status = 'draft' and not exists (
  select 1 from messages h where h.id = d.reply_to and ${needsLook("h")}))`;

/** `waiting`: only DRAFT_WAITING drafts (Tonight); without it every draft (the customer's thread). */
export async function loadDrafts(q: Query, shopId: string, opts: { waiting?: boolean } = {}): Promise<Draft[]> {
  const { rows } = await q.query<{
    id: string; customer_id: string; display_name: string; phone: string | null; text: string | null; channel: string;
    customer_channel: string;
    created_at: string; reply_to: string | null; question: string | null; label: string | null;
  }>(`
    select d.id, d.customer_id, c.display_name, c.phone, d.text, d.channel, c.channel as customer_channel,
           d.created_at::text as created_at,
           m.id as reply_to, m.text as question, m.label
    from messages d join customers c on c.id = d.customer_id left join messages m on m.id = d.reply_to
    where d.shop_id = $1 and ${opts.waiting ? DRAFT_WAITING : `d.direction = 'out' and d.status = 'draft'`}
    order by d.sent_at, d.created_at`, [shopId]);
  if (!rows.length) return [];

  const shop = (await q.query<{ language: string }>(`select language from shops where id = $1`, [shopId])).rows[0];
  const lang: Lang = shop?.language === "en" ? "en" : "ms";
  const items = (await q.query<{ name: string; aliases: string[]; unit: string; price: string }>(
    `select name, aliases, unit, price from items where shop_id = $1 and active order by length(name) desc`, [shopId]))
    .rows.map((i) => ({ ...i, price: Number(i.price) }));

  return Promise.all(rows.map(async (r) => {
    let text = repriceMentions(r.text ?? "", items);
    if (r.reply_to) {
      const orderId = await orderOf(q, shopId, { id: r.reply_to, label: r.label, customer_id: r.customer_id }, r.created_at);
      const summary = orderId ? await orderSummary(q, orderId, lang) : null;
      const extra = summary ?? (r.label === "question" && r.question ? priceLines(r.question, items, text) : null);
      // the DB summary once, right after the reply; an upsell line goes after the order (U2)
      const body = (summary ? stripSummary(text) : text).split("\n");
      const up = summary ? body.filter((l) => UPSELL.test(l)) : [];
      if (extra) text = [body.filter((l) => !up.includes(l)).join("\n"), extra, ...up].filter(Boolean).join("\n");
    }
    return {
      id: r.id, customerId: r.customer_id, customer: r.display_name, phone: r.phone, text, question: r.question,
      simulated: r.channel === "simulator", telegram: r.customer_channel === "telegram",
    };
  }));
}

/** Change a waiting draft's status and log what the seller did. Only this shop's outgoing drafts. */
async function settle(q: Query, shopId: string, id: string, status: "sent" | "discarded", text: string | null): Promise<ReplyResult> {
  const { rows } = await q.query(`
    with old as (
      select id, text from messages
      where id = $1 and shop_id = $2 and direction = 'out' and status = 'draft' for update
    ), upd as (
      update messages m set status = $3, text = coalesce($4, old.text), sent_at = case when $3 = 'sent' then now() else m.sent_at end
      from old where m.id = old.id returning m.id, m.text
    )
    insert into activity_log (shop_id, actor, kind, entity, entity_id, before, after)
    select $2, 'seller', $5, 'messages', old.id, jsonb_build_object('status', 'draft', 'text', old.text),
           jsonb_build_object('status', $3::text, 'text', upd.text)
    from old join upd on upd.id = old.id returning entity_id`,
  [id, shopId, status, text, status === "sent" ? "reply_sent" : "reply_discarded"]);
  return rows.length ? { ok: true } : { ok: false, error: "gone" };
}

/** The seller tapped Approve: record the text she sent. Sending itself is her tap in WhatsApp. */
export async function approveDraft(q: Query, shopId: string, id: string, text: string): Promise<ReplyResult> {
  const body = text.trim();
  if (!body) return { ok: false, error: "empty" };
  return settle(q, shopId, id, "sent", body);
}

/** The seller tapped Discard: the draft is kept for the record but never sent. */
export const discardDraft = (q: Query, shopId: string, id: string): Promise<ReplyResult> =>
  settle(q, shopId, id, "discarded", null);
