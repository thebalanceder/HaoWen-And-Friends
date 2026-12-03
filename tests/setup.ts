// schema.sql creates pg_trgm (P33), which Supabase has built in: every test PGlite loads it, so `new PGlite()` stays as is.
import { vi } from "vitest";

vi.mock("@electric-sql/pglite", async (orig) => {
  const m = await orig<typeof import("@electric-sql/pglite")>();
  const { pg_trgm } = await import("@electric-sql/pglite/contrib/pg_trgm");
  class PGlite extends m.PGlite {
    constructor(opts: import("@electric-sql/pglite").PGliteOptions = {}) {
      super({ ...opts, extensions: { pg_trgm, ...opts.extensions } });
    }
  }
  return { ...m, PGlite };
});
