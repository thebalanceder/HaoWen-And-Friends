// #102 Stats data layer. Plain SQL over a Db so tests run on PGlite; page.tsx wires in serverDb().
// Days are Malaysia days (YYYY-MM-DD). Simulator customers and messages are never counted.
import { aiStats, type AiStats } from "@/lib/aiCalls";
import { aiAccuracy, type Query } from "@/lib/orders";
import { ORDER_COUNTED } from "@/lib/plan";
import { DRAFT_WAITING, NEEDS_LOOK } from "@/lib/replies";

const MY = (col: string) => `(${col} at time zone 'Asia/Kuala_Lumpur')::date`;
/** Real customers' orders, not cancelled. `o` = orders, `c` = customers. */
const REAL = `o.shop_id = $1 and o.status <> 'cancelled' and c.channel <> 'simulator'`;
/** Orders that count (ORDER_COUNTED, the rule every page uses). */
const COUNTED = `${REAL} and ${ORDER_COUNTED}`;

export type Overview = {
  orders: number; revenue: number; pickups: number; look: number; drafts: number;
  unpaid: number; unpaid_rm: number; low_stock: number;
  /** Unpaid RM of live orders that don't count yet (over capacity or waiting for review), shown apart. */
  held_rm: number;
  ai: AiStats; accuracy: { labelled: number; relabelled: number; fixed_orders: number };
};

/** Today at a glance. orders/revenue: placed today; pickups: due today; the rest are what is waiting right now. */
export async function loadOverview(q: Query, shopId: string, day: string): Promise<Overview> {
  const [o, ai, accuracy] = await Promise.all([
    q.query<Omit<Overview, "ai" | "accuracy">>(`
      with lines as (
        select o.id, o.created_at, o.pickup_at, o.pay_status, ${ORDER_COUNTED} as counted,
          o.status in ('open', 'over_capacity') as live, sum(l.qty * l.unit_price)::float8 as total
        from orders o join customers c on c.id = o.customer_id left join order_lines l on l.order_id = o.id
        where ${REAL} group by o.id)
      select
        (select count(*) from lines where counted and ${MY("created_at")} = $2::date)::int as orders,
        (select coalesce(sum(total), 0) from lines where counted and ${MY("created_at")} = $2::date)::float8 as revenue,
        (select count(*) from lines where counted and ${MY("pickup_at")} = $2::date)::int as pickups,
        (select count(*) from messages d where d.shop_id = $1 and ${NEEDS_LOOK} and d.channel <> 'simulator')::int as look,
        (select count(*) from messages d where d.shop_id = $1 and ${DRAFT_WAITING} and d.channel <> 'simulator')::int as drafts,
        (select count(*) from lines where counted and pay_status <> 'paid')::int as unpaid,
        (select coalesce(sum(total), 0) from lines where counted and pay_status <> 'paid')::float8 as unpaid_rm,
        (select coalesce(sum(total), 0) from lines where live and not counted and pay_status <> 'paid')::float8 as held_rm,
        (select count(*) from items where shop_id = $1 and active and stock_qty is not null and low_stock_at is not null
           and stock_qty <= low_stock_at)::int as low_stock`, [shopId, day]),
    aiStats(q, shopId, day),
    aiAccuracy(q, shopId, 7),
  ]);
  return { ...o.rows[0], ai, accuracy };
}

export type Analytics = {
  days: number;
  perDay: { day: string; revenue: number }[]; // oldest first, one row per day, 0 on quiet days
  revenue: number; orders: number; avg: number; cost: number; profit: number;
  top: { name: string; qty: number }[];
  labels: Record<string, number>; // incoming messages by label ("none" = not labelled yet)
  payments: Record<"matched" | "mismatch" | "duplicate" | "unmatched", number>;
  status: Record<"open" | "done" | "cancelled", number>;
};

/** The last `days` Malaysia days up to and including `day`, by when each order/message/payment came in. */
export async function loadAnalytics(q: Query, shopId: string, day: string, days: number): Promise<Analytics> {
  const p = [shopId, day, days];
  const inWindow = (col: string) => `${MY(col)} between $2::date - ($3::int - 1) and $2::date`;
  const [perDay, top, labels, payments, status] = await Promise.all([
    q.query<{ day: string; revenue: number; orders: number; cost: number }>(`
      select to_char(d, 'YYYY-MM-DD') as day, coalesce(sum(l.qty * l.unit_price), 0)::float8 as revenue,
        count(distinct o.id)::int as orders, coalesce(sum(l.qty * coalesce(i.unit_cost, 0)), 0)::float8 as cost
      from generate_series($2::date - ($3::int - 1), $2::date, interval '1 day') d
      left join (orders o join customers c on c.id = o.customer_id) on ${COUNTED} and ${MY("o.created_at")} = d::date
      left join order_lines l on l.order_id = o.id left join items i on i.id = l.item_id
      group by d order by d`, p),
    q.query<{ name: string; qty: number }>(`
      select i.name, sum(l.qty)::int as qty
      from orders o join customers c on c.id = o.customer_id join order_lines l on l.order_id = o.id
      join items i on i.id = l.item_id
      where ${COUNTED} and ${inWindow("o.created_at")}
      group by i.name order by qty desc, i.name limit 5`, p),
    q.query<{ label: string; n: number }>(`
      select coalesce(label, 'none') as label, count(*)::int as n from messages
      where shop_id = $1 and direction = 'in' and channel <> 'simulator' and ${inWindow("sent_at")}
      group by 1`, p),
    q.query<{ result: string; n: number }>(`
      select p.result, count(*)::int as n from payments p join customers c on c.id = p.customer_id
      where p.shop_id = $1 and c.channel <> 'simulator' and ${inWindow("p.created_at")} group by 1`, p),
    q.query<{ status: string; n: number }>(`
      select case when o.status = 'over_capacity' then 'open' else o.status end as status, count(*)::int as n
      from orders o join customers c on c.id = o.customer_id
      where o.shop_id = $1 and c.channel <> 'simulator' and ${inWindow("o.created_at")} group by 1`, p),
  ]);
  const sum = (k: "revenue" | "orders" | "cost") => perDay.rows.reduce((n, r) => n + Number(r[k]), 0);
  const revenue = sum("revenue"), orders = sum("orders"), cost = sum("cost");
  return {
    days,
    perDay: perDay.rows.map((r) => ({ day: r.day, revenue: Number(r.revenue) })),
    revenue, orders, cost,
    avg: orders ? revenue / orders : 0,
    profit: revenue - cost,
    top: top.rows,
    labels: Object.fromEntries(labels.rows.map((r) => [r.label, r.n])),
    payments: { matched: 0, mismatch: 0, duplicate: 0, unmatched: 0, ...Object.fromEntries(payments.rows.map((r) => [r.result, r.n])) },
    status: { open: 0, done: 0, cancelled: 0, ...Object.fromEntries(status.rows.map((r) => [r.status, r.n])) },
  };
}
