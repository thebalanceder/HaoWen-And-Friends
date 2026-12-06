// POST /api/demo/slip (U1): the sample slip goes through the real matcher with the right amount and image hash.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchPayment } from "@/lib/payments";

const SHOP = "a0000000-0000-4000-8000-000000000001";
const rows = vi.fn();

vi.mock("@/lib/serverDb", () => ({ serverDb: () => ({ query: async () => ({ rows: rows() }) }) }));
vi.mock("@/lib/payments", async (orig) => ({
  ...(await orig<object>()),
  matchPayment: vi.fn(async () => ({ result: "matched", payment_id: "p", order_id: "o", amount: 0, expected: 0 })),
}));
vi.mock("@/app/api/demo/own", async (orig) => ({
  ...(await orig<object>()),
  ownShop: async () => ({ db: null, shop: { id: SHOP, name: "Kuih Kak Ani" } }),
}));
const { POST } = await import("@/app/api/demo/slip/route");

const call = (kind: string) => POST(new Request("http://x/api/demo/slip", { method: "POST", body: JSON.stringify({ shopId: SHOP, kind }) }));
const args = () => vi.mocked(matchPayment).mock.calls[0][1];

beforeEach(() => {
  rows.mockReset();
  vi.mocked(matchPayment).mockClear();
});

describe("POST /api/demo/slip", () => {
  it("matched: pays the newest unpaid order's total with a fresh slip", async () => {
    rows.mockReturnValue([{ customer_id: "c1", total: "24.00", name: "Aina" }]);
    const r = await call("matched");
    expect(await r.json()).toMatchObject({ customer: "Aina" });
    expect(args()).toMatchObject({ shopId: SHOP, customerId: "c1", amount: 24, imageHash: expect.stringMatching(/^demo-slip-/) });
  });

  it("mismatch: a different amount", async () => {
    rows.mockReturnValue([{ customer_id: "c1", total: "24.00", name: "Aina" }]);
    await call("mismatch");
    expect(args().amount).toBe(19);
  });

  it("duplicate: the shop's last slip again, same hash", async () => {
    rows.mockReturnValue([{ customer_id: "c4", amount: "28.00", image_hash: "demo-hash-dina-28", name: "Dina" }]);
    await call("duplicate");
    expect(args()).toMatchObject({ customerId: "c4", amount: 28, imageHash: "demo-hash-dina-28" });
  });

  it("409 when nothing is left to pay, or no slip to resend", async () => {
    rows.mockReturnValue([]);
    expect((await call("matched")).status).toBe(409);
    expect((await call("duplicate")).status).toBe(409);
    expect(matchPayment).not.toHaveBeenCalled();
  });

  it("400 on an unknown kind", async () => {
    expect((await call("fake")).status).toBe(400);
  });
});
