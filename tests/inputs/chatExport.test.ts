// P11 chat export parser: Android + iPhone fixtures, date styles, multi-line, media, incremental import.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseChatExport } from "@/lib/chatExport";
import { NormalizedMessage } from "@/lib/schemas";

const fixture = (name: string) => readFileSync(join(__dirname, "../fixtures/export", name), "utf8");

describe.each(["android.txt", "iphone.txt"])("parseChatExport %s", (name) => {
  const msgs = parseChatExport(fixture(name));

  it("returns valid NormalizedMessages from the export channel, no system lines", () => {
    for (const m of msgs) expect(NormalizedMessage.parse(m).channel).toBe("export");
    expect(msgs.some((m) => /end-to-end/.test(m.text ?? ""))).toBe(false);
    expect(msgs[0]).toMatchObject({ sender: "Aina", text: "Assalamualaikum kak", sent_at: expect.stringMatching(/^2026-11-28T20:16:/) });
  });

  it("joins multi-line messages", () => {
    expect(msgs[1].text).toMatch(/^Nak order seri muka 2 talam\nuntuk Sabtu/);
  });

  it("keeps media placeholders as text", () => {
    expect(msgs.some((m) => /Media omitted|image omitted/.test(m.text ?? ""))).toBe(true);
  });

  it("reads day/month and 12 am as midnight", () => {
    expect(msgs.at(-1)).toMatchObject({ text: "Dah transfer ye", sent_at: expect.stringMatching(/^2026-12-13T00:05:/) });
  });

  it("re-import adds 0; a longer file adds only the new ones", () => {
    const last = msgs.at(-1)!.sent_at;
    expect(parseChatExport(fixture(name), last)).toEqual([]);
    const longer = fixture(name).trimEnd() + "\n" + (name === "iphone.txt" ? "[14/12/26, 9:00:00 AM] Aina: Terima kasih" : "14/12/26, 9:00 am - Aina: Terima kasih");
    expect(parseChatExport(longer, last)).toEqual([
      { sender: "Aina", text: "Terima kasih", sent_at: "2026-12-14T09:00:00+08:00", channel: "export" },
    ]);
  });
});

describe("parseChatExport date styles", () => {
  it("Android 24h, 4-digit year", () => {
    expect(parseChatExport("01/12/2026, 21:01 - Aina: hi")[0].sent_at).toBe("2026-12-01T21:01:00+08:00");
  });

  it("iPhone 24h with seconds", () => {
    expect(parseChatExport("[01/12/2026, 21:01:05] Aina: hi")[0].sent_at).toBe("2026-12-01T21:01:05+08:00");
  });

  it("switches to month/day when the file proves it", () => {
    const us = "12/1/26, 9:01 PM - Aina: hi\n12/25/26, 10:00 AM - Aina: merry";
    expect(parseChatExport(us).map((m) => m.sent_at)).toEqual(["2026-12-01T21:01:00+08:00", "2026-12-25T10:00:00+08:00"]);
  });

  it("ignores junk before the first message and empty input", () => {
    expect(parseChatExport("")).toEqual([]);
    expect(parseChatExport("hello\n1/12/26, 9:01 pm - Aina: hi")).toHaveLength(1);
  });
});
