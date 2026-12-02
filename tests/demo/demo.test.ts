import { describe, expect, it } from "vitest";
import { SAMPLE_CHATS, sampleMessages, simulatorMessage, tomorrowMY } from "@/lib/demo";
import { NormalizedMessage } from "@/lib/schemas";

const now = new Date("2026-12-02T15:30:00Z"); // 23:30 in Malaysia

describe("demo helpers", () => {
  it("has sample chats for both seed shops", () => {
    expect(Object.keys(SAMPLE_CHATS).sort()).toEqual(["Bundle Ayu", "Kuih Kak Ani"]);
  });

  it("turns each shop's sample chat into valid paste messages, oldest first, all before now", () => {
    for (const name of Object.keys(SAMPLE_CHATS)) {
      const ms = sampleMessages(name, now);
      expect(ms.length).toBeGreaterThanOrEqual(3);
      for (const m of ms) {
        expect(NormalizedMessage.parse(m)).toMatchObject({ channel: "paste" });
        expect(m.sender).toBeTruthy();
        expect(Date.parse(m.sent_at)).toBeLessThan(now.getTime());
      }
      const times = ms.map((m) => Date.parse(m.sent_at));
      expect(times).toEqual([...times].sort((a, b) => a - b));
    }
  });

  it("has no sample chat for an unknown shop", () => {
    expect(sampleMessages("Nope", now)).toEqual([]);
  });

  it("simulator messages use channel simulator", () => {
    expect(simulatorMessage("nak 2 kotak", now)).toEqual({ sender: "Demo customer", text: "nak 2 kotak", sent_at: now.toISOString(), channel: "simulator" });
  });

  it("tomorrow is a Malaysia (UTC+8) date", () => {
    expect(tomorrowMY(now)).toBe("2026-12-03"); // 23:30 on 2 Dec in MY
    expect(tomorrowMY(new Date("2026-12-02T17:00:00Z"))).toBe("2026-12-04"); // 01:00 on 3 Dec in MY, still 2 Dec in UTC
  });
});
