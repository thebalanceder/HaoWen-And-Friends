// #96: messages must be in Supabase's realtime publication (#59) so the Inbox (P06) gets inserts live.
// PGlite has no realtime server, so this checks the publication; the end-to-end step is in PR #96's body.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create publication supabase_realtime; -- Supabase creates it empty
`;
const published = async () =>
  (await db.query<{ tablename: string }>(
    `select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by tablename`,
  )).rows.map((r) => r.tablename);

let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync("supabase/schema.sql", "utf8"));
}, 60_000);
afterAll(() => db?.close());

it("publishes messages to supabase_realtime", async () => {
  expect(await published()).toContain("messages");
});
