// #123: the "Needs a look" label says why the AI stopped, so an out-of-credit pause reads differently from a busy one.
import { describe, expect, it } from "vitest";
import { reasonKey } from "@/app/(app)/tonight/reasons";
import { stringKeys, t } from "@/lib/strings";

describe("reasonKey", () => {
  it("tells the three AI pauses apart", () => {
    expect(reasonKey("ai_paused", "no_credit")).toBe("reason.no_credit");
    expect(reasonKey("ai_paused", "rate_limit")).toBe("reason.rate_limit");
    expect(reasonKey("ai_paused", "timeout")).toBe("reason.timeout");
  });

  it("a pause with no known cause keeps the general pause label", () => {
    expect(reasonKey("ai_paused", "unknown")).toBe("reason.ai_paused");
  });

  it("review reasons keep their own label; unknown ones fall back", () => {
    expect(reasonKey("needs_review", "ambiguous_order")).toBe("reason.ambiguous_order");
    expect(reasonKey("needs_review", "target_closed")).toBe("reason.target_closed");
    expect(reasonKey("needs_review", "something_new")).toBe("reason.unknown");
    expect(reasonKey("needs_review", "no_credit")).toBe("reason.unknown"); // a pause cause, not a review reason
  });

  it("an order stopped by the shop status (#148) says so: full today, or closed", () => {
    expect(reasonKey("needs_review", "shop_full")).toBe("reason.shop_full");
    expect(reasonKey("needs_review", "shop_closed")).toBe("reason.shop_closed");
    expect(t("en", "reason.shop_full")).toBe("Shop full today. No order was made.");
    expect(t("ms", "reason.shop_closed")).toBe("Kedai tutup. Tempahan tidak dibuat.");
  });

  it("the out-of-credit label says messages are still saved, in both languages", () => {
    expect(stringKeys).toContain("reason.no_credit");
    expect(t("en", "reason.no_credit")).toBe("AI credit used up. Messages are still saved.");
    expect(t("ms", "reason.no_credit")).toBe("Kredit AI sudah habis. Mesej masih disimpan.");
  });
});
