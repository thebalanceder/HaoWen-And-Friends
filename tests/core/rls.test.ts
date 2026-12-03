// Runs supabase/schema.sql + seed.sql on a real Postgres (PGlite, in-process) with Supabase's
// roles and auth.uid() stubbed, then checks RLS, the seed totals and clone_demo_shop.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import expected from "../fixtures/seed-expected.json";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const TABLES = [
  "shops", "items", "ingredients", "recipe_lines", "customers", "messages", "real_messages",
  "orders", "order_lines", "payments", "activity_log", "chat_imports", "setup_sessions", "ai_calls",
];

// What Supabase provides before our schema runs.
const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

let db: PGlite;

/** Run fn as a signed-in user (role authenticated, auth.uid() = uid), then back to postgres. */
async function asUser<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}
const count = async (table: string) =>
  Number((await db.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0].n);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync("supabase/schema.sql", "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8")); // done-check: seed loads clean
}, 60_000);
afterAll(() => db?.close());

describe("seed", () => {
  it("has 2 demo shops, 25 messages, 2 low-stock items", async () => {
    expect(await count("shops")).toBe(2);
    expect(await count("messages")).toBe(25);
    const low = await db.query(`select name from items where stock_qty <= low_stock_at order by name`);
    expect(low.rows.map((r: any) => r.name)).toEqual([...expected.bundle_ayu.restock].sort());
  });

  it("matches the hand-worked revenue and cost in seed-expected.json", async () => {
    const { rows } = await db.query<{ shop_id: string; revenue: string; cost: string }>(`
      select o.shop_id, sum(l.qty * l.unit_price) as revenue, sum(l.qty * i.unit_cost) as cost
      from orders o join order_lines l on l.order_id = o.id join items i on i.id = l.item_id
      where o.status = 'open' group by o.shop_id`);
    for (const shop of [expected.kuih_kak_ani, expected.bundle_ayu]) {
      const r = rows.find((x) => x.shop_id === shop.shop_id)!;
      expect(Number(r.revenue)).toBe(shop.revenue);
      expect(Number(r.cost)).toBeCloseTo(shop.cost, 2);
      expect(Number(r.revenue) - Number(r.cost)).toBeCloseTo(shop.profit, 2);
    }
  });

  it("recipe costs equal the stored unit_cost", async () => {
    const { rows } = await db.query<{ name: string; recipe: string; unit_cost: string }>(`
      select i.name, sum(r.qty_per_unit * g.cost_per_buy_unit) as recipe, i.unit_cost
      from items i join recipe_lines r on r.item_id = i.id join ingredients g on g.id = r.ingredient_id
      group by i.id`);
    expect(rows).toHaveLength(3);
    for (const r of rows) expect(Number(r.recipe)).toBeCloseTo(Number(r.unit_cost), 2);
  });
});

describe("RLS + clone_demo_shop", () => {
  it("templates are invisible to signed-in users", async () => {
    for (const t of TABLES) expect(await asUser(A, () => count(t)), t).toBe(0);
  });

  it("user A clones both demo shops and sees only their copy", async () => {
    const ids = await asUser(A, async () =>
      (await db.query<{ id: string }>(`select clone_demo_shop($1) as id`, [A])).rows.map((r) => r.id));
    expect(ids).toHaveLength(2);
    await asUser(A, async () => {
      expect(await count("shops")).toBe(2);
      expect(await count("messages")).toBe(25);
      expect(await count("order_lines")).toBe(9);
      expect(await count("recipe_lines")).toBe(10);
      const s = await db.query<{ ok: boolean }>(
        `select bool_and(is_demo and owner_user_id = $1 and expires_at > now() + interval '23 hours') as ok from shops`, [A]);
      expect(s.rows[0].ok).toBe(true);
    });
  });

  it("a second user sees 0 rows in every table", async () => {
    for (const t of TABLES) expect(await asUser(B, () => count(t)), t).toBe(0);
  });

  it("a second user sees 0 of A's ai_calls (P30)", async () => {
    const shopA = (await db.query<{ id: string }>(`select id from shops where owner_user_id = $1 limit 1`, [A])).rows[0].id;
    await asUser(A, () => db.query(`insert into ai_calls (shop_id, model, ms, outcome) values ($1, 'm', 10, 'ok')`, [shopA]));
    expect(await asUser(A, () => count("ai_calls"))).toBe(1);
    expect(await asUser(B, () => count("ai_calls"))).toBe(0);
    await asUser(B, () => expect(db.query(`insert into ai_calls (shop_id, model, ms, outcome) values ($1, 'm', 10, 'ok')`, [shopA])).rejects.toThrow(/row-level security/));
  });

  it("a second user cannot write into A's shop or clone for A", async () => {
    const shopA = (await db.query<{ id: string }>(`select id from shops where owner_user_id = $1 limit 1`, [A])).rows[0].id;
    await asUser(B, async () => {
      await expect(db.query(`insert into items (shop_id, name, price) values ($1, 'x', 1)`, [shopA])).rejects.toThrow(/row-level security/);
      const upd = await db.query(`update shops set name = 'hacked' where id = $1`, [shopA]);
      expect(upd.affectedRows ?? 0).toBe(0);
      await expect(db.query(`select clone_demo_shop($1)`, [A])).rejects.toThrow(/only clone for yourself/);
    });
  });

  it("anon cannot call clone_demo_shop", async () => {
    await db.exec(`set role anon`);
    try {
      await expect(db.query(`select clone_demo_shop($1)`, [A])).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec(`reset role`);
    }
  });
});

describe("reset_demo + cleanup_expired_demos (P09)", () => {
  const rows = (uid: string) => asUser(uid, async () => ({
    shops: (await db.query<{ id: string }>(`select id from shops order by name`)).rows.map((r) => r.id),
    messages: await count("messages"),
    open: Number((await db.query<{ n: number }>(`select count(*)::int as n from orders where status = 'open'`)).rows[0].n),
  }));

  it("reset gives the caller fresh seed copies and leaves other users alone", async () => {
    await asUser(B, () => db.query(`select clone_demo_shop($1)`, [B]));
    const before = await rows(A);
    const b = await rows(B);
    await asUser(A, async () => {
      await db.query(`update orders set status = 'cancelled'`); // the visitor plays around
      await db.query(`insert into messages (shop_id, customer_id, direction, channel, text, sent_at)
        select shop_id, id, 'in', 'simulator', 'hi', now() from customers limit 1`);
      const ids = (await db.query<{ id: string }>(`select reset_demo($1) as id`, [A])).rows.map((r) => r.id);
      expect(ids).toHaveLength(2);
    });
    const after = await rows(A);
    expect(after.shops).toHaveLength(2);
    expect(after.shops.some((id) => before.shops.includes(id))).toBe(false);
    expect(after.messages).toBe(25);
    expect(after.open).toBeGreaterThan(0);
    expect(after.open).toBe(before.open);
    expect(await rows(B)).toEqual(b);
  });

  it("a user cannot reset someone else's demo; anon cannot reset at all", async () => {
    await asUser(B, () => expect(db.query(`select reset_demo($1)`, [A])).rejects.toThrow(/only for yourself/));
    await db.exec(`set role anon`);
    try {
      await expect(db.query(`select reset_demo($1)`, [A])).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec(`reset role`);
    }
  });

  it("cleanup deletes only expired demo copies, never templates or live copies", async () => {
    await db.query(`update shops set expires_at = now() - interval '1 minute' where owner_user_id = $1`, [B]);
    const n = (await db.query<{ n: number }>(`select cleanup_expired_demos() as n`)).rows[0].n;
    expect(n).toBe(2);
    expect(await count("shops")).toBe(4); // 2 templates + A's 2
    expect((await rows(B)).shops).toHaveLength(0);
    expect((await rows(A)).messages).toBe(25);
    await asUser(A, () => expect(db.query(`select cleanup_expired_demos()`)).rejects.toThrow(/permission denied/));
  });
});

describe("clone_demo_shop times (#78)", () => {
  const C = "33333333-3333-4333-8333-333333333333";

  it("a clone of an old template keeps pickup times of day in MYT, moved to tomorrow", async () => {
    // Age the templates as if the seed ran 2 days 9h04m ago: created_at back, pickups on that day's "tomorrow".
    await db.exec(`
      update shops set created_at = created_at - interval '2 days 9 hours 4 minutes' where is_demo and owner_user_id is null;
      update orders o set pickup_at = (((s.created_at at time zone 'Asia/Kuala_Lumpur')::date + 1)
          + (o.pickup_at at time zone 'Asia/Kuala_Lumpur')::time) at time zone 'Asia/Kuala_Lumpur'
        from shops s where s.id = o.shop_id and s.is_demo and s.owner_user_id is null;`);
    const pickups = await asUser(C, async () => {
      await db.query(`select clone_demo_shop($1)`, [C]);
      return (await db.query<{ name: string; day: number; at: string }>(`
        select distinct s.name, (o.pickup_at at time zone 'Asia/Kuala_Lumpur')::date
                 - (now() at time zone 'Asia/Kuala_Lumpur')::date as day,
               to_char(o.pickup_at at time zone 'Asia/Kuala_Lumpur', 'HH24:MI') as at
        from orders o join shops s on s.id = o.shop_id order by s.name`)).rows;
    });
    expect(pickups).toEqual([
      { name: "Bundle Ayu", day: 1, at: "18:00" },
      { name: "Kuih Kak Ani", day: 1, at: "10:00" },
    ]);
  });
});
