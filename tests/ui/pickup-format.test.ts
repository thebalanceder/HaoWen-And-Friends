// A date-only pickup (00:00 Malaysia time, see tidyPickup) shows the day alone (6 Dec test B3).
import { describe, expect, it } from "vitest";
import { pickup } from "@/app/(app)/inbox/format";

describe("pickup()", () => {
  it("drops the time of a date-only pickup and keeps a real one", () => {
    expect(pickup("2026-12-07T00:00:00+08:00", "ms")).not.toMatch(/\d:\d\d/);
    expect(pickup("2026-12-07T00:00:00+08:00", "en")).not.toMatch(/\d:\d\d/);
    expect(pickup("2026-12-07T16:00:00+08:00", "en")).toMatch(/4:00/);
  });
});

describe("pickupTime() on Orders (run 7 N3)", () => {
  it("is null for a date-only CSV pickup instead of 12:00 am", async () => {
    const { pickupTime } = await import("@/app/(app)/orders/days");
    expect(pickupTime("2026-12-07T00:00:00+08:00", "en")).toBeNull();
    expect(pickupTime("2026-12-07T10:00:00+08:00", "en")).toMatch(/10:00/);
  });
});
