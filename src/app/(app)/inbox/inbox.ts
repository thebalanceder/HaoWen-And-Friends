// P06 Inbox data layer. Plain functions over a Db so tests run on PGlite; actions.ts wires in serverDb().
import { formRowsToMessages, MAX_CSV_ROWS, parseCsv } from "@/lib/formCsv";
import { splitPaste } from "@/lib/paste";
import { chatFromZip, parseChatExport } from "@/lib/chatExport";
import { importScreenshot } from "@/lib/screenshot";
import { processMessage, retryMessage } from "@/lib/process";
import { unseen, type Db } from "@/lib/orders";
import { needsLook } from "@/lib/replies";
import { saveFormEmails } from "@/lib/tracker";
import { Label, NormalizedMessage, type Channel, type MessageStatus } from "@/lib/schemas";

const MYT = 8 * 3600_000; // Malaysia: UTC+8, no DST
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// "1/12, 9:01 pm" · "1/12/26, 9:01:05 AM" · "01/12/2026, 21:01". Day before month (Malaysian WhatsApp).
const STAMP = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?,? (\d{1,2}):(\d{2})(?::(\d{2}))?\s?([ap])?\.?m?\.?$/i;

/** A raw WhatsApp stamp → ISO time. A yearless stamp more than a day ahead belongs to last year. Unreadable → now. */
export function stampToIso(stamp: string | undefined, now: Date): string {
  const m = stamp ? STAMP.exec(stamp.trim()) : null;
  if (!m) return now.toISOString();
  const [, d, mo, y, h, mi, s, ap] = m;
  let hour = Number(h);
  if (ap) {
    if (hour < 1 || hour > 12) return now.toISOString();
    hour = (hour % 12) + (ap.toLowerCase() === "p" ? 12 : 0);
  }
  const day = Number(d), month = Number(mo), min = Number(mi), sec = Number(s ?? 0);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || min > 59 || sec > 59) return now.toISOString();
  const at = (year: number) => Date.UTC(year, month - 1, day, hour, min, sec) - MYT;
  let year = y ? Number(y.length === 2 ? `20${y}` : y) : new Date(now.getTime() + MYT).getUTCFullYear();
  if (!y && at(year) > now.getTime() + 86400_000) year -= 1;
  // reject 31/2 and friends: Date.UTC would roll them into the next month
  if (new Date(Date.UTC(year, month - 1, day)).getUTCMonth() !== month - 1) return now.toISOString();
  return new Date(at(year)).toISOString();
}

export type Normalized = { ok: true; messages: NormalizedMessage[] } | { ok: false; error: "empty" | "needs_sender" };

/** Pasted text → paste-channel messages. Lines without a WhatsApp sender take `fromWho`; none given → ask. */
export function toNormalized(text: string, fromWho: string | undefined, now: Date): Normalized {
  const parts = splitPaste(text);
  if (parts.length === 0) return { ok: false, error: "empty" };
  const who = fromWho?.trim() || undefined;
  if (!who && parts.some((p) => !p.sender)) return { ok: false, error: "needs_sender" };
  return {
    ok: true,
    messages: parts.map((p, i) => ({
      sender: p.sender ?? who,
      text: p.text,
      // no stamp: now, nudged by 1 ms per line so the paste order survives "newest first"
      sent_at: p.stamp ? stampToIso(p.stamp, now) : new Date(now.getTime() + i).toISOString(),
      channel: "paste" as const,
    })),
  };
}

type Process = (shopId: string, m: NormalizedMessage, db: Db) => Promise<unknown>;

/** The oldest stored `ai_paused` message with the same sender, text and image (#158): pasting it again is "try again". */
async function pausedTwin(db: Db, shopId: string, m: NormalizedMessage): Promise<string | undefined> {
  const { rows } = await db.query<{ id: string }>(`
    select m.id from messages m join customers c on c.id = m.customer_id
    where m.shop_id = $1 and m.direction = 'in' and m.status = 'ai_paused' and c.channel = $2 and c.channel_ref = $3
      and m.text is not distinct from $4 and m.image_path is not distinct from $5
    order by m.sent_at limit 1`, [shopId, m.channel, m.sender ?? "unknown", m.text ?? null, m.image ?? null]);
  return rows[0]?.id;
}

/** Process pasted messages: one customer's lines in order (an order before its change), customers side by side.
 *  A line that matches a paused message re-runs that message instead of saving a second row. */
export async function ingest(db: Db, shopId: string, messages: NormalizedMessage[], process: Process = processMessage) {
  const bySender = new Map<string, NormalizedMessage[]>();
  for (const m of messages) bySender.set(m.sender ?? "", [...(bySender.get(m.sender ?? "") ?? []), m]);
  // paused: saved, but the AI didn't read it (busy, slow or out of credit); noCredit: the out-of-credit share (#123)
  let ok = 0, failed = 0, paused = 0, noCredit = 0;
  await Promise.all([...bySender.values()].map(async (list) => {
    for (const m of list) {
      try {
        const twin = await pausedTwin(db, shopId, m);
        const r = (twin ? await retryMessage(db, shopId, twin) : await process(shopId, m, db)) as { status?: unknown; review_reason?: unknown } | undefined;
        if (r?.status === "ai_paused") {
          paused++;
          if (r.review_reason === "no_credit") noCredit++;
          continue;
        }
        ok++;
      } catch (e) {
        // the message may already be stored as `new`; it stays in the inbox for a retry
        console.error("inbox: processMessage failed", e);
        failed++;
      }
    }
  }));
  return { ok, failed, paused, noCredit };
}

/** Google Form CSV → messages, minus rows already imported, through `ingest`. Null: no order rows in the file. */
export async function importCsv(db: Db, shopId: string, csv: string, now: Date, process: Process = processMessage) {
  const rows = formRowsToMessages(parseCsv(csv), now);
  if (rows.length === 0) return null;
  const fresh = await unseen(db, shopId, rows);
  if (fresh.length > MAX_CSV_ROWS) return "too_many_rows" as const; // before any paid call
  const out = { ...(await ingest(db, shopId, fresh, process)), skipped: rows.length - fresh.length };
  await saveFormEmails(db, shopId, rows); // after ingest: that's where new form customers are created
  return out;
}

/** A WhatsApp chat export (.txt, or the .zip iPhone makes) → the customers' messages, minus ones already in, through `ingest`.
 *  `me`: the seller's own name in the chat, left out. Not given and more than one sender → "pick" so the seller says which is her. */
export async function importExport(db: Db, shopId: string, file: Buffer, me: string | undefined, now: Date, process: Process = processMessage) {
  const zip = file.length >= 4 && file.readUInt32LE(0) === 0x04034b50;
  const text = zip ? chatFromZip(file) : file.toString("utf8");
  if (text === null) return "bad_file" as const;
  // shortcut: only the last 14 days; older lines are past orders. Widen if sellers ask for history.
  const all = parseChatExport(text, new Date(now.getTime() - 14 * 86400_000).toISOString());
  const senders = [...new Set(all.map((m) => m.sender ?? ""))];
  if (!me?.trim() && senders.length > 1) return { pick: senders };
  const rows = all.filter((m) => m.sender !== me?.trim());
  if (rows.length === 0) return null;
  const fresh = await unseen(db, shopId, rows);
  if (fresh.length > MAX_CSV_ROWS) return "too_many_rows" as const; // before any paid call
  return { ...(await ingest(db, shopId, fresh, process)), skipped: rows.length - fresh.length };
}

/** A chat screenshot (data URL) → the vision read, each customer bubble through processMessage. Null: no customer bubbles. */
export async function importShot(db: Db, shopId: string, image: string, now: Date) {
  const date = new Date(now.getTime() + MYT).toISOString().slice(0, 10); // screenshots show times only: today in Malaysia
  const res = await importScreenshot(shopId, image, db, { date });
  if (res.length === 0) return null;
  const paused = res.filter((r) => r.status === "ai_paused");
  const noCredit = paused.filter((r) => r.review_reason === "no_credit").length;
  return { ok: res.length - paused.length, failed: 0, paused: paused.length, noCredit, skipped: 0 };
}

export type InboxMessage = {
  id: string;
  text: string | null;
  image: string | null;
  channel: Channel;
  sentAt: string;
  label: Label | null;
  labelBy: "ai" | "seller" | null;
  status: MessageStatus;
};
export type InboxCustomer = { id: string; name: string; messages: InboxMessage[] };

type Row = {
  id: string; customer_id: string; display_name: string; text: string | null; image_path: string | null;
  channel: Channel; sent_at: string | Date; label: Label | null; label_by: "ai" | "seller" | null; status: MessageStatus;
};

/** Incoming messages per customer; the customer with the newest message first, newest first inside.
 *  With `customerId`, only that customer (the thread page). */
export async function loadInbox(db: Db, shopId: string, customerId?: string, limit = 300): Promise<InboxCustomer[]> {
  if (customerId !== undefined && !UUID.test(customerId)) return [];
  const { rows } = await db.query<Row>(`
    select m.id, m.customer_id, c.display_name, m.text, m.image_path, m.channel, m.sent_at, m.label, m.label_by, m.status
    from messages m join customers c on c.id = m.customer_id
    where m.shop_id = $1 and m.direction = 'in' and ($3::uuid is null or m.customer_id = $3::uuid)
    order by m.sent_at desc, m.created_at desc
    limit $2`, [shopId, limit, customerId ?? null]);
  const out = new Map<string, InboxCustomer>();
  for (const r of rows) {
    const c = out.get(r.customer_id) ?? { id: r.customer_id, name: r.display_name, messages: [] };
    c.messages.push({
      id: r.id, text: r.text, image: r.image_path, channel: r.channel,
      sentAt: new Date(r.sent_at).toISOString(), label: r.label, labelBy: r.label_by, status: r.status,
    });
    out.set(r.customer_id, c);
  }
  return [...out.values()];
}

// U4 chips after "Semua" (all). `look` is not a chip: it sorts a row up and shows "Perlu semak".
export const FILTERS = ["orders", "questions", "cancel", "complaint"] as const;
export type Filter = (typeof FILTERS)[number];
export const toFilter = (v: unknown): Filter | undefined => FILTERS.find((f) => f === v);

export type OrderBrief = {
  id: string;
  pickupAt: string | null;
  status: "open" | "over_capacity";
  payStatus: "unpaid" | "paid" | "check";
  changed: boolean;
  total: number; // RM, from the DB's unit_price (never from the AI)
  lines: { item: string; qty: number; unit: string }[];
};
export type CustomerRow = {
  id: string; name: string; last: InboxMessage; orders: OrderBrief[];
  flags: Record<Filter | "look", boolean>;
  real: boolean; // has a non-simulator message; only these are counted
};
export type InboxView = {
  rows: CustomerRow[];
  counts: Record<Filter, number>; // customers per chip; the same whatever the filter
  people: number; // real customers in the list
  waiting: number; // real customers with something flagged: same data as the chips, no time window
};

type OrderRow = {
  id: string; customer_id: string; pickup_at: string | Date | null; status: OrderBrief["status"];
  pay_status: OrderBrief["payStatus"]; changed: boolean; item: string; unit: string; qty: number; unit_price: string | number;
};

/** Inbox home: chip counts and one row per customer with their open orders, flagged rows first. From saved data.
 *  Counts leave simulator messages and simulator customers out (AGENTS.md rule 8). */
export async function loadInboxView(db: Db, shopId: string, filter?: Filter): Promise<InboxView> {
  const [customers, orders, flagged] = await Promise.all([
    loadInbox(db, shopId),
    db.query<OrderRow>(`
      select o.id, o.customer_id, o.pickup_at, o.status, o.pay_status, o.changed, i.name as item, i.unit, l.qty, l.unit_price
      from orders o join order_lines l on l.order_id = o.id join items i on i.id = l.item_id
      where o.shop_id = $1 and o.status in ('open', 'over_capacity')
      order by o.pickup_at nulls last, o.created_at, i.name`, [shopId]),
    // which customers each chip counts: real messages only
    // question / cancel / complaint count while no reply to it was sent
    db.query<{ customer_id: string; look: boolean; questions: boolean; cancel: boolean; complaint: boolean }>(`
      select m.customer_id,
             bool_or(${needsLook("m")}) as look,
             bool_or(m.label = 'question' and not m.answered) as questions,
             bool_or(m.label = 'cancel' and not m.answered) as cancel,
             bool_or(m.label = 'complaint' and not m.answered) as complaint
      from (select m.*, exists (select 1 from messages r where r.reply_to = m.id and r.status = 'sent') as answered
            from real_messages m where m.shop_id = $1 and m.direction = 'in') m
      group by m.customer_id`, [shopId]),
  ]);

  const byCustomer = new Map<string, OrderBrief[]>();
  const byId = new Map<string, OrderBrief>();
  for (const r of orders.rows) {
    let o = byId.get(r.id);
    if (!o) {
      o = {
        id: r.id, pickupAt: r.pickup_at ? new Date(r.pickup_at).toISOString() : null, status: r.status,
        payStatus: r.pay_status, changed: r.changed, total: 0, lines: [],
      };
      byId.set(r.id, o);
      byCustomer.set(r.customer_id, [...(byCustomer.get(r.customer_id) ?? []), o]);
    }
    o.lines.push({ item: r.item, qty: r.qty, unit: r.unit });
    o.total = Math.round(o.total * 100 + r.qty * Math.round(Number(r.unit_price) * 100)) / 100; // sen, no float drift
  }
  const flags = new Map(flagged.rows.map((f) => [f.customer_id, f]));
  const realCustomers = new Set(flagged.rows.map((f) => f.customer_id)); // has at least one non-simulator message

  const rows: CustomerRow[] = customers.map((c) => {
    const f = flags.get(c.id);
    const own = byCustomer.get(c.id) ?? [];
    return {
      id: c.id, name: c.name, last: c.messages[0], orders: own,
      flags: {
        orders: own.length > 0 && realCustomers.has(c.id),
        look: Boolean(f?.look), questions: Boolean(f?.questions), cancel: Boolean(f?.cancel), complaint: Boolean(f?.complaint),
      },
      real: realCustomers.has(c.id),
    };
  });
  // flagged first, newest first inside each group (sort is stable)
  rows.sort((a, b) => Number(needsHer(b)) - Number(needsHer(a)));
  const counts = Object.fromEntries(FILTERS.map((k) => [k, rows.filter((r) => r.flags[k]).length])) as Record<Filter, number>;
  return {
    rows: filter ? rows.filter((r) => r.flags[filter]) : rows, counts,
    people: rows.filter((r) => r.real).length, waiting: rows.filter((r) => r.real && needsHer(r)).length,
  };
}

/** Something on this row waits for the seller: a look, or an unanswered question, cancel or complaint. */
export function needsHer(r: Pick<CustomerRow, "flags">): boolean {
  return r.flags.look || r.flags.questions || r.flags.cancel || r.flags.complaint;
}

/** Out-of-credit banner (#123): the newest incoming message the AI handled was paused because ILMU said 402.
 *  The next message that goes through after a top-up turns it off. */
export async function creditOut(db: Db, shopId: string): Promise<boolean> {
  const { rows } = await db.query<{ out: boolean }>(`
    select status = 'ai_paused' and ai_json->>'reason' = 'no_credit' as out
    from messages
    where shop_id = $1 and direction = 'in' and status in ('processed', 'needs_review', 'ai_paused')
    order by created_at desc, sent_at desc limit 1`, [shopId]);
  return rows[0]?.out === true;
}

/** Names for "From who?" autocomplete: each once, A to Z. */
export async function customerNames(db: Db, shopId: string): Promise<string[]> {
  const { rows } = await db.query<{ name: string }>(
    `select distinct display_name as name from customers where shop_id = $1 order by 1`, [shopId]);
  return rows.map((r) => r.name);
}

/** The seller changes a message's label. Logged for undo. False when the message isn't this shop's incoming one. */
export async function relabel(db: Db, shopId: string, messageId: string, label: Label): Promise<boolean> {
  const next = Label.parse(label);
  if (!UUID.test(messageId)) return false;
  return db.transaction(async (tx) => {
    const { rows } = await tx.query<{ label: Label | null }>(
      `select label from messages where id = $1 and shop_id = $2 and direction = 'in' for update`, [messageId, shopId]);
    if (rows.length === 0) return false;
    await tx.query(`update messages set label = $2, label_by = 'seller' where id = $1`, [messageId, next]);
    // JSON built in SQL: postgres.js would store a JSON.stringify'd param as a jsonb string, not an object
    await tx.query(`
      insert into activity_log (shop_id, actor, kind, entity, entity_id, before, after)
      values ($1, 'seller', 'label_changed', 'messages', $2,
              jsonb_build_object('label', $3::text), jsonb_build_object('label', $4::text))`,
      [shopId, messageId, rows[0].label, next]);
    return true;
  });
}
