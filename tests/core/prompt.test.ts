// The prompt's day list: the model picks a date from it instead of doing weekday maths.
import { describe, expect, it } from "vitest";
import { weekDays } from "@/lib/process";

describe("weekDays", () => {
  it("starts at today in Malaysia time and names each day in Malay and English", () => {
    const days = weekDays(new Date("2026-12-01T20:00:00Z")); // 04:00 Wed 2 Dec in Malaysia
    expect(days).toHaveLength(8);
    expect(days[0]).toBe("2026-12-02 Rabu/Wednesday (hari ini/today)");
    expect(days[1]).toBe("2026-12-03 Khamis/Thursday (esok/tomorrow)");
    expect(days[4]).toBe("2026-12-06 Ahad/Sunday");
    expect(days[7]).toBe("2026-12-09 Rabu/Wednesday");
  });
});
