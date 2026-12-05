// supabase/migrations applied in order must build the same DB as supabase/schema.sql (review #11).
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, it } from "vitest";

const SUPABASE_STUBS = `create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;`;
// CRLF to LF: a Windows checkout (autocrlf) would otherwise make function bodies differ
const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const migrations = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort()
  .map((f) => read(`supabase/migrations/${f}`));
const schema = read("supabase/schema.sql");

// Everything in schema public that the app depends on, as sorted text rows.
const CATALOG = `
  select 'col ' || table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '') as row
    from information_schema.columns where table_schema = 'public'
  union all select 'con ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid)
    from pg_constraint where connamespace = 'public'::regnamespace
  union all select 'idx ' || indexdef from pg_indexes where schemaname = 'public'
  union all select 'rls ' || relname || ' ' || relrowsecurity from pg_class
    where relnamespace = 'public'::regnamespace and relkind = 'r'
  union all select 'pol ' || tablename || ' ' || policyname || ' ' || cmd || ' ' || coalesce(qual, '') || ' ' || coalesce(with_check, '')
    from pg_policies where schemaname = 'public'
  union all select 'view ' || viewname || ' ' || definition from pg_views where schemaname = 'public'
  union all select 'fn ' || pg_get_functiondef(p.oid) || ' acl ' || coalesce(p.proacl::text, '')
    from pg_proc p where pronamespace = 'public'::regnamespace and prokind = 'f'
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')  -- skip pg_trgm's functions
  union all select 'ext ' || extname from pg_extension
  order by 1`;

describe("migrations", () => {
  const dbs: PGlite[] = [];
  const fresh = async (...sql: string[]) => {
    const db = new PGlite();
    dbs.push(db);
    await db.exec(SUPABASE_STUBS);
    for (const s of sql) await db.exec(s);
    return db;
  };
  const catalog = async (db: PGlite) => (await db.query<{ row: string }>(CATALOG)).rows.map((r) => r.row);
  afterEach(async () => { await Promise.all(dbs.splice(0).map((d) => d.close())); });

  it("applied in order build the same schema as schema.sql", async () => {
    const fromMigrations = await catalog(await fresh(...migrations));
    expect(fromMigrations.length).toBeGreaterThan(100);
    expect(fromMigrations).toEqual(await catalog(await fresh(schema)));
  }, 60_000);

  it("give a working DB: tables, real_messages view, trigram % on messages.text, demo functions", async () => {
    const db = await fresh(...migrations, read("supabase/seed.sql"));
    for (const t of ["shops", "messages", "orders", "payments", "ai_calls", "activity_log", "setup_sessions"])
      await db.query(`select 1 from ${t} limit 1`);
    expect((await db.query(`select 1 from real_messages limit 1`)).rows.length).toBe(1);
    const { rows } = await db.query<{ s: number }>(
      `select similarity(text, $1) as s from messages where text % $1 order by s desc limit 1`, ["nak order kuih"]);
    expect(rows.length).toBe(1);
    expect((await db.query(`select clone_demo_shop(gen_random_uuid())`)).rows.length).toBeGreaterThan(0);
    await db.query(`select cleanup_expired_demos()`);
  }, 60_000);

  it("are idempotent: re-running them on a DB built from schema.sql changes nothing", async () => {
    const db = await fresh(schema);
    const before = await catalog(db);
    for (const m of migrations) await db.exec(m);
    expect(await catalog(db)).toEqual(before);
  }, 60_000);
});
