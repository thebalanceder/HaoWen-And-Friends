// #78: jsonb writes must store objects, not JSON string scalars. postgres.js serializes a param the server
// describes as jsonb with JSON.stringify, so an already-stringified value lands as a jsonb *string*.
// PGlite alone accepts both, so this fake copies postgres.js: describe the query, stringify jsonb params.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { pgDb, type Pg } from "@/lib/serverDb";
import { complaint, finishMessage, type Db } from "@/lib/orders";
import { logActivity, orderSnapshot, undo } from "@/lib/undo";

const KUIH = "a0000000-0000-4000-8000-000000000001";
const AINA_ORDER = "f0000000-0000-4000-8000-000000000002";
const JSONB = 3802;

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;

let pg: PGlite;
let meta: PGlite; // schema only: describes param types (a PGlite transaction can't describe)
let db: Db;
const unsafe = (q: Pick<PGlite, "query">) => async (sql: string, params: unknown[] = []) => {
  const { queryParams } = await meta.describeQuery(sql);
  // postgres.js also stringifies a param the SQL casts inline as $n::jsonb (#94)
  const isJsonb = (i: number) => queryParams[i]?.dataTypeID === JSONB || new RegExp(`\\$${i + 1}::jsonb\\b`).test(sql);
  const sent = params.map((p, i) => (isJsonb(i) && p !== null ? JSON.stringify(p) : p));
  return (await q.query(sql, sent)).rows;
};
const one = async (sql: string, params: unknown[] = []) => (await pg.query<any>(sql, params)).rows[0];

beforeAll(async () => {
  meta = new PGlite();
  await meta.exec(SUPABASE_STUB);
  await meta.exec(readFileSync("supabase/schema.sql", "utf8"));
}, 60_000);

beforeEach(async () => {
  pg = new PGlite();
  await pg.exec(SUPABASE_STUB);
  await pg.exec(readFileSync("supabase/schema.sql", "utf8"));
  await pg.exec(readFileSync("supabase/seed.sql", "utf8"));
  const fake: Pg = { unsafe: unsafe(pg), begin: (fn) => pg.transaction((tx) => fn({ unsafe: unsafe(tx) })) };
  db = pgDb(fake);
}, 60_000);
afterEach(async () => { await pg?.close(); });
afterAll(async () => { await meta?.close(); });

describe("jsonb writes store objects (#78)", () => {
  it("the fake reproduces the bug for a stringified $n::jsonb param", async () => {
    const r = await db.query<{ t: string }>(`select jsonb_typeof($1::jsonb) t`, [JSON.stringify({ a: 1 })]);
    expect(r.rows[0].t).toBe("string");
  });

  it("messages.ai_json is an object, so ->>'reason' reads", async () => {
    const m = await one(`select id from messages where shop_id = $1 and direction = 'in' limit 1`, [KUIH]);
    await finishMessage(db, m.id, "needs_review", null, { reason: "ambiguous_order", candidate_order_ids: [] });
    const row = await one(`select jsonb_typeof(ai_json) t, ai_json->>'reason' reason from messages where id = $1`, [m.id]);
    expect(row).toEqual({ t: "object", reason: "ambiguous_order" });
  });

  it("complaint_received after is an object", async () => {
    const m = await one(`select id, customer_id from messages where shop_id = $1 and direction = 'in' limit 1`, [KUIH]);
    await complaint(db, KUIH, m.customer_id, m.id);
    const row = await one(`select jsonb_typeof(after) t from activity_log where kind = 'complaint_received'`);
    expect(row.t).toBe("object");
  });

  it("logged before/after are objects and undo restores from them", async () => {
    const before = await orderSnapshot(db, AINA_ORDER);
    await pg.exec(`update order_lines set qty = 5 where order_id = '${AINA_ORDER}'`);
    const id = await logActivity(db, { shopId: KUIH, actor: "ai", kind: "order_changed", entity: "orders",
      entityId: AINA_ORDER, before, after: await orderSnapshot(db, AINA_ORDER) });
    const row = await one(`select jsonb_typeof(before) b, jsonb_typeof(after) a from activity_log where id = $1`, [id]);
    expect(row).toEqual({ b: "object", a: "object" });
    await undo(db, KUIH, id);
    expect((await one(`select qty from order_lines where order_id = $1`, [AINA_ORDER])).qty).toBe(2);
  });
});
