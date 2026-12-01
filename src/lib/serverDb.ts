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
  return {
    query: run(sql),
    transaction: (fn) => Promise.resolve(sql.begin((tx) => fn({ query: run(tx) }))),
  };
}

let client: Db | undefined; // one pool per server instance
export function serverDb(): Db {
  if (client) return client;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (.env.local)");
  // prepare: false — Supabase's transaction pooler (port 6543) can't keep prepared statements
  // max: 1, idle_timeout: 20 — each serverless instance holds one short-lived connection so the pooler isn't exhausted
  return (client = pgDb(postgres(url, { prepare: false, max: 1, idle_timeout: 20 })));
}
