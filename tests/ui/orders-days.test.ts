import { describe, expect, it } from "vitest";
import { byPickupDay } from "@/app/(app)/orders/days";
import type { OrderView } from "@/app/(app)/orders/orders";

const o = (id: string, pickupAt: string | null, total: number): OrderView => ({
  id, customerId: "c", customer: id, pickupAt, status: "open", payStatus: "unpaid", changed: false, total, counted: true, lines: [], change: null, undo: null,
  track: "received", trackToken: "t", notice: "whatsapp", phone: null, lang: "ms",
});

describe("byPickupDay", () => {
  // 5 Dec 2026, 10:00 in Malaysia
  const now = new Date("2026-12-05T02:00:00Z");

  it("groups by Malaysia day, marks past pickups late, sums sen-exact", () => {
    const g = byPickupDay(
      [
        o("late", "2026-12-05T00:30:00Z", 10.1), // 8:30 today
        o("today", "2026-12-05T08:00:00Z", 0.2),
        o("tmrw", "2026-12-05T17:00:00Z", 5), // 1:00 am on the 6th in Malaysia
        o("none", null, 1),
      ],
      now,
    );
    expect(g.map((d) => [d.key, d.offset, d.orders.map((x) => x.id)])).toEqual([
      ["2026-12-05", 0, ["late", "today"]],
      ["2026-12-06", 1, ["tmrw"]],
      [null, null, ["none"]],
    ]);
    expect(g[0].orders.map((x) => x.late)).toEqual([true, false]);
    expect(g[0].total).toBe(10.3);
  });
});
