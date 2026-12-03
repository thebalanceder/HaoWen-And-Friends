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
}, 60_000);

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

// postgres.js with max: 1 deadlocks when `begin` waits for the connection while plain queries keep
// queuing on it (paste ran 4 messages in parallel and hung). pgDb must never overlap them.
describe("pgDb concurrency", () => {
  it("never runs a plain query while a transaction is open", async () => {
    let inQuery = 0, inTx = 0, overlaps = 0;
    const tick = () => new Promise((r) => setTimeout(r, 5));
    const conn: Pg = {
      unsafe: async () => { inQuery++; if (inTx) overlaps++; await tick(); inQuery--; return []; },
      begin: async (fn) => {
        inTx++; if (inQuery) overlaps++;
        try { return await fn({ unsafe: async () => { await tick(); return []; } }); } finally { inTx--; }
      },
    };
    const db = pgDb(conn);
    const worker = async () => {
      await db.query(`a`);
      await tick();
      await db.transaction(async (tx) => { await tx.query(`b`); await tx.query(`c`); });
      await db.query(`d`);
    };
    await Promise.all([1, 2, 3, 4].map(worker));
    expect(overlaps).toBe(0);
  });
});
