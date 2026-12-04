// #90: rows written before #78 hold jsonb STRING scalars. repairJsonb (run by serverDb on each server start)
// unwraps them, so undo and the review list read them with no manual SQL step.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pgDb, repairJsonb, type Pg } from "@/lib/serverDb";
import type { Db } from "@/lib/orders";
import { orderSnapshot, undo } from "@/lib/undo";
import { loadLook } from "@/app/(app)/tonight/tonight";

const KUIH = "a0000000-0000-4000-8000-000000000001";
const AINA_ORDER = "f0000000-0000-4000-8000-000000000002"; // open, seri muka x2

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;

let pg: PGlite;
let db: Db;
const unsafe = (q: Pick<PGlite, "query">) => async (sql: string, params?: unknown[]) => (await q.query(sql, params)).rows;
const one = async (sql: string, params: unknown[] = []) => (await pg.query<any>(sql, params)).rows[0];
// to_jsonb(text) is exactly what the pre-#78 writes stored: a jsonb string holding the JSON text
const asString = (v: unknown) => `to_jsonb('${JSON.stringify(v).replace(/'/g, "''")}'::text)`;

beforeEach(async () => {
  pg = new PGlite();
  await pg.exec(SUPABASE_STUB);
  await pg.exec(readFileSync("supabase/schema.sql", "utf8"));
  await pg.exec(readFileSync("supabase/seed.sql", "utf8"));
  const fake: Pg = { unsafe: unsafe(pg), begin: (fn) => pg.transaction((tx) => fn({ unsafe: unsafe(tx) })) };
  db = pgDb(fake);
}, 60_000);
afterEach(async () => { await pg?.close(); });

describe("repairJsonb (#90)", () => {
  it("unwraps pre-#78 string rows so undo and the review list read them", async () => {
    const before = await orderSnapshot(db, AINA_ORDER);
    await pg.exec(`update order_lines set qty = 5 where order_id = '${AINA_ORDER}'`);
    const after = await orderSnapshot(db, AINA_ORDER);
    const { id } = await one(`
      insert into activity_log (shop_id, actor, kind, entity, entity_id, before, after)
      values ('${KUIH}', 'ai', 'order_changed', 'orders', '${AINA_ORDER}', ${asString(before)}, ${asString(after)})
      returning id`);
    const m = await one(`select id from messages where shop_id = $1 and direction = 'in' limit 1`, [KUIH]);
    await pg.exec(`update messages set status = 'needs_review',
      ai_json = ${asString({ reason: "ambiguous_order", candidate_order_ids: [AINA_ORDER] })} where id = '${m.id}'`);
    await pg.exec(`update setup_sessions set transcript = ${asString([])}, draft = ${asString({})}`);

    await repairJsonb(db);

    expect(await one(`select jsonb_typeof(before) b, jsonb_typeof(after) a from activity_log where id = $1`, [id]))
      .toEqual({ b: "object", a: "object" });
    await undo(db, KUIH, Number(id));
    expect((await one(`select qty from order_lines where order_id = $1`, [AINA_ORDER])).qty).toBe(2);
    const look = (await loadLook(db, KUIH)).find((l) => l.messageId === m.id);
    expect(look?.reason).toBe("ambiguous_order");
    expect(look?.candidates.map((c) => c.id)).toEqual([AINA_ORDER]);
  });

  it("is a no-op on clean rows and safe to run again", async () => {
    const snap = async () => (await pg.query(`select id, before, after from activity_log order by id`)).rows;
    const was = await snap();
    await repairJsonb(db);
    await repairJsonb(db);
    expect(await snap()).toEqual(was);
  });
});
