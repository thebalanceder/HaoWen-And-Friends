// POST /api/slips (#124): each ILMU failure gets its own status and seller copy.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AiInvalid, AiPaused } from "@/lib/ilmu";
import { readSlip } from "@/lib/payments";

const SHOP = "a0000000-0000-4000-8000-000000000001";
const CUSTOMER = "c0000000-0000-4000-8000-000000000001";

vi.mock("@/lib/serverDb", () => ({ serverDb: () => null }));
vi.mock("@/lib/payments", async (orig) => ({ ...(await orig<object>()), readSlip: vi.fn() }));
vi.mock("@/app/api/demo/own", async (orig) => ({
  ...(await orig<object>()),
  ownShop: async () => ({ db: null, shop: { id: SHOP, name: "Kuih Kak Ani" } }),
}));
const { POST } = await import("@/app/api/slips/route");

const call = () => POST(new Request("http://x/api/slips", {
  method: "POST", body: JSON.stringify({ shopId: SHOP, customerId: CUSTOMER, image: "data:image/png;base64,AA" }),
}));

beforeEach(() => vi.mocked(readSlip).mockReset());

describe("POST /api/slips when the slip can't be read", () => {
  it.each([
    ["no_credit", 402, /credit/i],
    ["rate_limit", 503, /paused/i],
    ["timeout", 503, /paused/i],
  ] as const)("AiPaused %s -> %i", async (reason, status, copy) => {
    vi.mocked(readSlip).mockRejectedValueOnce(new AiPaused(reason));
    const r = await call();
    expect(r.status).toBe(status);
    expect(await r.json()).toMatchObject({ result: "ai_paused", reason, error: expect.stringMatching(copy) });
  });

  it("AiInvalid -> 422 needs_review", async () => {
    vi.mocked(readSlip).mockRejectedValueOnce(new AiInvalid("not json"));
    const r = await call();
    expect(r.status).toBe(422);
    expect(await r.json()).toMatchObject({ result: "needs_review", reason: "invalid_ai_output", error: expect.any(String) });
  });

  it("blurry slip -> 422 unreadable_slip", async () => {
    vi.mocked(readSlip).mockResolvedValueOnce({ amount: null, reference: null, paid_on: null, clear: false });
    const r = await call();
    expect(r.status).toBe(422);
    expect(await r.json()).toMatchObject({ result: "needs_review", reason: "unreadable_slip", error: expect.any(String) });
  });
});
