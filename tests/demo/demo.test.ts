import { describe, expect, it } from "vitest";
import { demoSteps, detectAiBanner, formatApiError, isStaleCopy, SAMPLE_CHATS, sampleMessages, simulatorMessage, tomorrowMY, withDraftText } from "@/lib/demo";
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

describe("stale demo copy", () => {
  // now = 23:30 on 2 Dec in MY; expires_at = clone time + 24 h
  it("is fresh when cloned earlier today in Malaysia", () => {
    expect(isStaleCopy("2026-12-03T00:30:00Z", now)).toBe(false); // cloned 08:30 on 2 Dec MY
  });
  it("is stale when cloned yesterday in Malaysia, even under 24 h ago", () => {
    expect(isStaleCopy("2026-12-02T15:00:00Z", now)).toBe(true); // cloned 23:00 on 1 Dec MY
  });
  it("uses the Malaysia day, not the UTC day", () => {
    // cloned 2 Dec 15:30Z = 23:30 on 2 Dec MY; at 3 Dec 00:30 MY (still 2 Dec UTC) it is stale
    expect(isStaleCopy("2026-12-03T15:30:00Z", new Date("2026-12-02T16:30:00Z"))).toBe(true);
  });
  it("treats a missing expiry as fresh", () => {
    expect(isStaleCopy(null, now)).toBe(false);
  });
});

describe("P21 error copy & AI banner helpers", () => {
  it("maps 402 and no_credit to clear out-of-credit copy in EN and BM", () => {
    expect(formatApiError(402, {}, "en")).toMatch(/AI credit used up/i);
    expect(formatApiError(503, { code: "no_credit" }, "ms")).toMatch(/Kredit AI sudah habis/i);
  });

  it("maps 429, 503, and ai_paused to clear paused copy in EN and BM", () => {
    expect(formatApiError(503, { code: "ai_paused" }, "en")).toMatch(/temporarily paused/i);
    expect(formatApiError(429, {}, "ms")).toMatch(/AI berhenti sekejap/i);
  });

  it("preserves friendly 400 validation messages and falls back when empty", () => {
    expect(formatApiError(400, { error: "Type a message first" }, "en")).toBe("Type a message first");
    expect(formatApiError(400, {}, "en")).toMatch(/check your input/i);
    expect(formatApiError(422, {}, "ms")).toMatch(/semak maklumat/i);
  });

  it("handles offline (0), auth (401), not found (404), and server (500) errors cleanly", () => {
    expect(formatApiError(0, null, "en")).toMatch(/internet/i);
    expect(formatApiError(401, null, "en")).toMatch(/session expired/i);
    expect(formatApiError(404, null, "en")).toMatch(/not found/i);
    expect(formatApiError(500, null, "ms")).toMatch(/masalah sementara/i);
  });

  it("detects no_credit over generic ai_paused and ignores processed messages", () => {
    expect(detectAiBanner([{ status: "processed" }, { status: "needs_review" }])).toBeNull();
    expect(detectAiBanner([{ status: "ai_paused", review_reason: "rate_limit" }])).toBe("ai_paused");
    expect(
      detectAiBanner([
        { status: "ai_paused", review_reason: "timeout" },
        { status: "ai_paused", ai_json: { reason: "no_credit" } },
      ]),
    ).toBe("no_credit");
  });
});

describe("withDraftText: demo drafts show the app's draft text", () => {
  it("swaps a waiting draft's raw text for the DB-filled one and leaves other rows alone", () => {
    const rows = [
      { id: "in1", direction: "in", text: "Kak nak 3 kotak kuih lapis untuk esok petang ye" },
      { id: "d1", direction: "out", text: "Baik kak, dah catat ye" },
    ];
    const filled = "Baik kak, dah catat ye\n3 × Kuih lapis (kotak) = RM30.00\nJumlah RM30.00 · Ambil Sab, 6 Dis, 4:00 PTG";
    expect(withDraftText(rows, [{ id: "d1", text: filled }])).toEqual([rows[0], { ...rows[1], text: filled }]);
    expect(withDraftText(rows, [])).toEqual(rows);
  });

  it("demoSteps: seeded inbox rows tick nothing; the visitor's chat, order and approve do (#190)", () => {
    const seed = [{ id: "s1", direction: "in", channel: "paste", label: "order" }];
    expect(demoSteps([], seed, new Set())).toEqual([false, false, false]);
    const phone = [{ id: "m1", direction: "in", channel: "simulator", label: "question" }];
    expect(demoSteps(phone, seed, new Set())).toEqual([true, false, false]);
    const ordered = [{ ...phone[0], label: "order" }, { id: "d1", direction: "out", channel: "simulator" }];
    expect(demoSteps(ordered, seed, new Set(["d1"]))).toEqual([true, true, true]);
    expect(demoSteps([], [{ id: "f1", direction: "in", channel: "form", label: "order" }], new Set())).toEqual([true, true, false]);
  });
});
