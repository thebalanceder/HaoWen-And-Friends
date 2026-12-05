// #205: the demo routes must never see a signed-in seller's real shop.
import { describe, expect, it, vi } from "vitest";

type Row = { id: string; name: string; is_demo: boolean };
const rows: Row[] = [
  { id: "11111111-1111-1111-1111-111111111111", name: "Real Shop", is_demo: false },
  { id: "22222222-2222-2222-2222-222222222222", name: "Kuih Kak Ani", is_demo: true },
];

// a tiny stand-in for the Supabase query builder: eq filters rows, order/maybeSingle resolve them
function fakeDb() {
  return {
    from: () => {
      let out = rows;
      const q = {
        select: () => q,
        eq: (col: keyof Row, v: unknown) => ((out = out.filter((r) => r[col] === v)), q),
        order: async () => ({ data: out, error: null }),
        maybeSingle: async () => ({ data: out[0] ?? null, error: null }),
      };
      return q;
    },
  };
}
vi.mock("@/lib/db", () => ({ userDb: async () => fakeDb() }));

const { ownShop, myShops } = await import("@/app/api/demo/own");

describe("demo shop guard", () => {
  it("ownShop refuses the seller's real shop", async () => {
    expect(await ownShop(rows[0].id)).toBeNull();
  });

  it("ownShop accepts their demo copy", async () => {
    expect((await ownShop(rows[1].id))?.shop.id).toBe(rows[1].id);
  });

  it("myShops lists only demo copies", async () => {
    const db = fakeDb() as unknown as Parameters<typeof myShops>[0];
    expect((await myShops(db)).map((s) => s.name)).toEqual(["Kuih Kak Ani"]);
  });
});
