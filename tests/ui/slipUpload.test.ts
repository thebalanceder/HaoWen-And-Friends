import { describe, expect, it } from "vitest";
import { result } from "@/app/(app)/inbox/SlipUpload";
import { t } from "@/lib/strings";

const s = (k: Parameters<typeof t>[1]) => t("en", k);
const r = (result: "matched" | "mismatch" | "duplicate" | "unmatched", amount: number | null, expected: number | null) =>
  ({ result, payment_id: "p", order_id: null, amount, expected });

describe("#191 slip result line", () => {
  it("says each of the four results plainly", () => {
    expect(result(r("matched", 60, 60), s)).toBe("Matched · RM60.00. Order marked paid.");
    expect(result(r("mismatch", 50, 60), s)).toBe("Mismatch: slip RM50.00, order RM60.00.");
    expect(result(r("duplicate", 60, null), s)).toContain("Duplicate.");
    expect(result(r("unmatched", 60, null), s)).toContain("No unpaid order");
  });
});
