// U3/U4/U5 (6 Dec user test): Tonight, Orders, Stats and the nav badges read one rule for what counts
// (ORDER_COUNTED / isCounted, DRAFT_WAITING, NEEDS_LOOK) and agree on one shop.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it } from "vitest";
import { loadInboxView } from "@/app/(app)/inbox/inbox";
import { loadOrders, splitTotal } from "@/app/(app)/orders/orders";
import { loadAnalytics, loadOverview } from "@/app/(app)/stats/stats";
import { loadTonight, planDate } from "@/app/(app)/tonight/tonight";
import { tomorrowMY } from "@/lib/demo";
import type { Db } from "@/lib/orders";
import { DRAFT_WAITING, NEEDS_LOOK } from "@/lib/replies";

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;

let pg: PGlite;
let db: Db;
let shop: string;

beforeEach(async () => {
  pg = new PGlite();
  await pg.exec(SUPABASE_STUB);
  await pg.exec(readFileSync("supabase/schema.sql", "utf8"));
  db = { query: (sql, params) => pg.query(sql, params), transaction: (fn) => pg.transaction((tx) => fn(tx)) } as Db;
  shop = (await db.query<{ id: string }>(
    `insert into shops (name, business_type) values ('Kedai Ujian', 'made_to_order') returning id`)).rows[0].id;
  const item = (await db.query<{ id: string }>(
    `insert into items (shop_id, name, price) values ($1, 'Kuih', 10) returning id`, [shop])).rows[0].id;
  const pickup = `${tomorrowMY(new Date())}T10:00:00+08:00`;

  /** A customer whose message became an order of `qty` × `price`; `review` keeps the message needs_review and
   *  `draft` adds the AI's reply to it (a holding reply when in review). */
  const add = async (name: string, qty: number, price: number, status: string, review = false, draft = true) => {
    const c = (await db.query<{ id: string }>(`
      insert into customers (shop_id, display_name, channel, channel_ref) values ($1, $2, 'paste', $2) returning id`,
      [shop, name])).rows[0].id;
    const m = (await db.query<{ id: string }>(`
      insert into messages (shop_id, customer_id, direction, channel, text, sent_at, label, status)
      values ($1, $2, 'in', 'paste', 'nak order', now(), 'order', $3) returning id`,
      [shop, c, review ? "needs_review" : "processed"])).rows[0].id;
    const o = (await db.query<{ id: string }>(`
      insert into orders (shop_id, customer_id, pickup_at, status, source_message_id) values ($1, $2, $3, $4, $5) returning id`,
      [shop, c, pickup, status, m])).rows[0].id;
    await db.query(`insert into order_lines (order_id, item_id, qty, unit_price) values ($1, $2, $3, $4)`, [o, item, qty, price]);
    if (draft) await db.query(`
      insert into messages (shop_id, customer_id, direction, channel, text, sent_at, status, reply_to)
      values ($1, $2, 'out', 'paste', 'Baik kak', now(), 'draft', $3)`, [shop, c, m]);
  };
  await add("Rizal", 8, 10, "open"); // counted: RM80, with a normal draft reply
  await add("Hafiz", 18, 10, "over_capacity", false, false); // RM180 past capacity
  await add("Hakim", 2, 10, "open", true); // RM20 waiting for review
  await add("Zara", 2, 12, "open", true); // RM24 waiting for review
}, 60_000);
afterEach(async () => {
  await pg?.close();
});

const count = async (where: string) =>
  Number((await db.query<{ n: number }>(`select count(*)::int as n from messages d where d.shop_id = $1 and ${where}`, [shop])).rows[0].n);

it("Tonight, Orders and Stats agree on money: RM80 counted, RM224 not confirmed", async () => {
  const today = planDate(new Date(), "today");
  const tonight = await loadTonight(db, shop, tomorrowMY(new Date()));
  const orders = await loadOrders(db, shop);
  const overview = await loadOverview(db, shop, today);
  const week = await loadAnalytics(db, shop, today, 7);

  expect(tonight.plan).toMatchObject({ revenue: 80, order_count: 1, pending_review: 2, over_capacity: 1 });
  expect(orders.live).toHaveLength(4); // every live order is still listed
  expect(splitTotal(orders.live)).toEqual({ counted: 80, held: 224 });
  expect(overview).toMatchObject({ orders: 1, revenue: 80, unpaid: 1, unpaid_rm: 80, held_rm: 224 });
  expect(week).toMatchObject({ revenue: 80, orders: 1 });
  expect(week.top).toEqual([{ name: "Kuih", qty: 8 }]);
});

it("each pending thing is in one place, and every count of it agrees", async () => {
  const tonight = await loadTonight(db, shop, tomorrowMY(new Date()));
  const overview = await loadOverview(db, shop, planDate(new Date(), "today"));

  // U4: Hakim and Zara are under Needs a look only; their holding drafts are not also under To approve
  expect(tonight.look.map((l) => l.customer).sort()).toEqual(["Hakim", "Zara"]);
  expect(tonight.approve.map((a) => a.customer)).toEqual(["Rizal"]);
  // U5: the nav badges (layout.tsx), Tonight and Stats count the same rows
  expect(await count(DRAFT_WAITING)).toBe(tonight.approve.length);
  expect(await count(NEEDS_LOOK)).toBe(tonight.look.length);
  expect(overview).toMatchObject({ drafts: 1, look: 2 });
});

it("N2 (run 6): a review order whose holding reply was sent counts and leaves Needs a look, so banner and list agree", async () => {
  // Zara is now like Edison in run 6: her holding reply to the needs_review message was already sent
  await db.query(`update messages set status = 'sent' where direction = 'out' and reply_to in (
    select m.id from messages m join customers c on c.id = m.customer_id where c.display_name = 'Zara')`);
  const tonight = await loadTonight(db, shop, tomorrowMY(new Date()));
  const overview = await loadOverview(db, shop, planDate(new Date(), "today"));
  const inbox = await loadInboxView(db, shop);

  expect(tonight.plan).toMatchObject({ revenue: 104, order_count: 2, pending_review: 1 });
  expect(tonight.look.map((l) => l.customer)).toEqual(["Hakim"]); // the one order the banner says is not counted
  expect(await count(NEEDS_LOOK)).toBe(1);
  expect(overview).toMatchObject({ look: 1 });
  expect(inbox.rows.filter((r) => r.flags.look).map((r) => r.name)).toEqual(["Hakim"]);
});
