// Production Db: raw SQL against Supabase Postgres over DATABASE_URL (postgres.js).
// Server-only: never import from a client component. Connects as the DB owner, so RLS does NOT apply;
// callers must already know the shop belongs to the signed-in seller (or is trusted, e.g. a webhook).
import postgres from "postgres";
import type { Db } from "./orders";

type Unsafe = { unsafe(sql: string, params?: any[]): PromiseLike<any[]> };
/** The slice of postgres.js the adapter uses (lets tests pass a PGlite-backed fake). */
export type Pg = Unsafe & { begin<T>(fn: (tx: Unsafe) => Promise<T>): PromiseLike<T> };

const run = (c: Unsafe) => async (sql: string, params?: unknown[]) => ({ rows: [...(await c.unsafe(sql, params as any[]))] });

/** Wrap a postgres.js client as a `Db`. A throw inside `transaction` rolls back and rethrows. */
export function pgDb(sql: Pg): Db {
  // One at a time: postgres.js (max: 1) deadlocks when `begin` waits for the connection while plain queries
  // keep queuing on it. Work outside the DB (ILMU calls) still runs in parallel.
  let last: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => PromiseLike<T>): Promise<T> => {
    const p = last.then(fn);
    last = p.catch(() => {});
    return p;
  };
  return {
    query: (q, params) => serial(() => run(sql)(q, params)),
    transaction: (fn) => serial(() => sql.begin((tx) => fn({ query: run(tx) }))),
  };
}

/** #90: rows written before #78 hold jsonb STRING scalars ("{\"reason\":...}"); unwrap them in place.
 *  Idempotent: the `where` makes it a no-op on clean rows. serverDb runs it once per server instance, so every
 *  deploy repairs whatever DB it points at with no manual SQL step. */
export async function repairJsonb(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    for (const [table, col] of [["messages", "ai_json"], ["activity_log", "before"], ["activity_log", "after"],
      ["setup_sessions", "transcript"], ["setup_sessions", "draft"]])
      await tx.query(`update ${table} set ${col} = (${col} #>> '{}')::jsonb where jsonb_typeof(${col}) = 'string'`);
  });
}

let client: Db | undefined; // one pool per server instance
export function serverDb(): Db {
  if (client) return client;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (.env.local)");
  // prepare: false — Supabase's transaction pooler (port 6543) can't keep prepared statements
  // max: 1, idle_timeout: 20 — each serverless instance holds one short-lived connection so the pooler isn't exhausted
  client = pgDb(postgres(url, { prepare: false, max: 1, idle_timeout: 20 }));
  // queued first (pgDb runs one at a time), so later queries see repaired rows; a failure must not take the app down
  repairJsonb(client).catch((e) => console.error("repairJsonb failed (#90)", e));
  return client;
}
