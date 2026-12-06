// Try demo, Telegram mode: the real adapter runs, the bot's replies are captured (never sent), and the fake chat id
// is stable per demo shop. processMessage is mocked; DB is PGlite.
import { pickupText } from "@/lib/replies";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoChatId, demoTelegram } from "@/lib/channels/telegramDemo";
import type { ProcessResult } from "@/lib/schemas";

const SHOP = "a0000000-0000-4000-8000-000000000001";
const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;
const processed: ProcessResult = {
  message_id: "e0000000-0000-4000-8000-000000000001", status: "processed", ai: null,
  order_id: "f0000000-0000-4000-8000-000000000001", review_reason: null, candidate_order_ids: [],
};
const now = new Date("2026-12-05T12:00:00Z");

describe("Try demo Telegram", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_STUB);
    await db.exec(readFileSync("supabase/schema.sql", "utf8"));
    await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  }, 60_000);

  it("chat id is a stable safe integer per shop and differs between shops", () => {
    expect(demoChatId(SHOP)).toBe(demoChatId(SHOP));
    expect(Number.isSafeInteger(demoChatId(SHOP))).toBe(true);
    expect(demoChatId(SHOP)).not.toBe(demoChatId("b0000000-0000-4000-8000-000000000001"));
  });

  it("start → name → order: bot replies come back, the order goes to processMessage", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const process = vi.fn().mockResolvedValue(processed);

    const a = await demoTelegram(SHOP, "/start", db, now, { process });
    expect(a.outcome.kind).toBe("asked_name");
    expect(a.replies).toEqual([expect.stringMatching(/nama|name/i)]);

    const b = await demoTelegram(SHOP, "Aina", db, now, { process });
    expect(b.outcome).toMatchObject({ kind: "named", name: "Aina" });
    expect(b.replies).toEqual([expect.stringContaining("Aina")]);
    expect(process).not.toHaveBeenCalled();

    const c = await demoTelegram(SHOP, "nak 2 kotak seri muka esok", db, now, { process });
    // The seeded order came from this message, so the bot acknowledges it right away (items, total, pickup).
    expect(c).toMatchObject({ outcome: { kind: "message", result: processed, acknowledged: true } });
    // the seed picks up tomorrow 10:00 Malaysia time, so the date moves with the clock
    const tomorrow = pickupText(`${new Date(Date.now() + 8 * 3600e3 + 864e5).toISOString().slice(0, 10)}T10:00:00+08:00`, "ms"); // as drafts write it
    expect(c.replies).toEqual([expect.stringMatching(/Aina[\s\S]*RM28\.00/)]);
    expect(c.replies[0]).toContain(tomorrow);
    expect(process.mock.calls[0][1]).toMatchObject({
      sender: String(demoChatId(SHOP)), channel: "telegram", text: "nak 2 kotak seri muka esok", sent_at: now.toISOString(),
    });
    expect(fetchMock).not.toHaveBeenCalled(); // never reaches the Telegram API
    vi.unstubAllGlobals();
  });
});
