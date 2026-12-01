// P04b: the postgres.js -> Db adapter keeps the transaction contract. A PGlite-backed fake stands in
// for postgres.js (`unsafe` + `begin`), so this stays offline.
import { describe, it, expect, beforeEach } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { pgDb, type Pg } from "../../src/lib/serverDb";

let pg: PGlite;
const unsafe = (q: { query: PGlite["query"] }) => async (sql: string, params?: unknown[]) => (await q.query(sql, params)).rows;
const fake = (): Pg => ({
  unsafe: unsafe(pg),
  begin: (fn) => pg.transaction((tx) => fn({ unsafe: unsafe(tx) })),
});

beforeEach(async () => {
  pg = new PGlite();
  await pg.query(`create table t (n int)`);
});

describe("pgDb", () => {
  it("query returns { rows } with params", async () => {
    const db = pgDb(fake());
    await db.query(`insert into t values ($1), ($2)`, [1, 2]);
    expect((await db.query<{ n: number }>(`select n from t order by n`)).rows).toEqual([{ n: 1 }, { n: 2 }]);
  });

  it("transaction commits and returns the callback value", async () => {
    const db = pgDb(fake());
    const out = await db.transaction(async (tx) => {
      await tx.query(`insert into t values ($1)`, [7]);
      return (await tx.query<{ c: number }>(`select count(*)::int as c from t`)).rows[0].c;
    });
    expect(out).toBe(1);
    expect((await db.query(`select n from t`)).rows).toEqual([{ n: 7 }]);
  });

  it("transaction rolls back and rethrows when the callback throws", async () => {
    const db = pgDb(fake());
    await expect(db.transaction(async (tx) => {
      await tx.query(`insert into t values (9)`);
      throw new Error("boom");
    })).rejects.toThrow("boom");
    expect((await db.query(`select n from t`)).rows).toEqual([]);
  });
});
