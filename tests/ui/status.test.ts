import { describe, expect, it } from "vitest";
import { Label, MessageStatus, Order } from "@/lib/schemas";
import { statusMeta } from "@/components/status";
import { t } from "@/lib/strings";

// Design brief §1: "Status is never colour alone. Every status has an icon and a word."
const kinds = {
  order: Order.shape.status.options,
  pay: Order.shape.pay_status.options,
  message: MessageStatus.options,
  label: Label.options,
} as const;

describe("statusMeta", () => {
  for (const [kind, values] of Object.entries(kinds)) {
    it(`gives every ${kind} value an icon and a word in BM and English`, () => {
      for (const value of values) {
        const m = statusMeta(kind as keyof typeof kinds, value as never);
        expect(m.icon, `${kind}:${value}`).toBeTruthy();
        expect(t("ms", m.word).trim(), `${kind}:${value} ms`).not.toBe("");
        expect(t("en", m.word).trim(), `${kind}:${value} en`).not.toBe("");
      }
    });
  }

  it("uses the brief's colours: paid is green, check needs a look, complaint is red", () => {
    expect(statusMeta("pay", "paid")).toMatchObject({ tone: "ok" });
    expect(t("en", statusMeta("pay", "paid").word)).toBe("Paid");
    expect(t("ms", statusMeta("pay", "paid").word)).toBe("Dah bayar");
    expect(statusMeta("pay", "check").tone).toBe("look");
    expect(statusMeta("message", "draft").tone).toBe("wait");
    expect(statusMeta("message", "needs_review").tone).toBe("look");
    expect(statusMeta("label", "complaint").tone).toBe("bad");
    expect(statusMeta("label", "change").tone).toBe("change");
  });
});
