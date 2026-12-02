// P10 screenshot import: 3 recorded-style flash reads -> expected messages; seller bubbles never become orders.
// ILMU is mocked (callJson); the DB is real Postgres (PGlite + schema.sql + seed.sql).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AiInvalid, AiPaused, callJson } from "@/lib/ilmu";
import { bubbleTime, importScreenshot, screenshotMessages, ScreenshotRead } from "@/lib/screenshot";
import { NormalizedMessage, ProcessResult } from "@/lib/schemas";

vi.mock("@/lib/ilmu", async (orig) => ({ ...(await orig<typeof import("@/lib/ilmu")>()), callJson: vi.fn() }));

const KUIH = "a0000000-0000-4000-8000-000000000001";
const IMAGE = "data:image/png;base64,iVBORw0KGgo=";
const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;
const fx = (dir: string, name: string) => JSON.parse(readFileSync(join(__dirname, "../fixtures", dir, name), "utf8"));
const SHOTS = ["order-thread.json", "seller-confirms.json", "cut-off.json"];

describe.each(SHOTS)("screenshotMessages %s", (name) => {
  const f = fx("screenshots", name);
  const out = screenshotMessages(ScreenshotRead.parse(f.read), f.options);

  it("gives the expected messages, left bubbles only", () => {
    expect(out.map((o) => ({ ...o.msg, unclear: o.unclear }))).toEqual(f.expected);
    for (const o of out) NormalizedMessage.parse(o.msg);
  });

  it("never turns a seller (right) bubble into a message", () => {
    const right = f.read.bubbles.filter((b: { side: string }) => b.side === "right").map((b: { text: string }) => b.text);
    expect(out.some((o) => right.includes(o.msg.text))).toBe(false);
  });
});

describe("bubbleTime", () => {
  it.each([
    ["9:01 pm", "2026-12-01T21:01:00+08:00"],
    ["12:05 am", "2026-12-01T00:05:00+08:00"],
    ["12:30 PM", "2026-12-01T12:30:00+08:00"],
    ["9:01 p.m.", "2026-12-01T21:01:00+08:00"],
    ["21.45", "2026-12-01T21:45:00+08:00"],
    ["25:00", null],
    ["13:00 pm", null],
    [null, null],
  ])("%s -> %s", (t, iso) => expect(bubbleTime("2026-12-01", t)).toBe(iso));
});

describe("importScreenshot", () => {
  let db: PGlite;
  const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
  const count = async (sql: string, params: unknown[] = []) => Number((await one<{ n: number }>(sql, params))!.n);

  beforeEach(async () => {
    vi.mocked(callJson).mockReset();
    db = new PGlite();
    await db.exec(SUPABASE_STUB);
    await db.exec(readFileSync("supabase/schema.sql", "utf8"));
    await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  }, 60_000);

  it("processes customer bubbles in order; only the customer's order becomes an order", async () => {
    const shot = fx("screenshots", "order-thread.json");
    const order = fx("ilmu", "new-order.json").ai;
    const chat = { ...fx("ilmu", "question.json").ai, label: "other", draft: "" };
    vi.mocked(callJson).mockResolvedValueOnce(shot.read).mockResolvedValueOnce(chat).mockResolvedValueOnce(order).mockResolvedValueOnce(chat);

    const res = (await importScreenshot(KUIH, IMAGE, db, shot.options)).map((r) => ProcessResult.parse(r));
    expect(res.map((r) => r.status)).toEqual(["processed", "processed", "processed"]);
    expect(res.filter((r) => r.order_id)).toHaveLength(1);
    expect(vi.mocked(callJson).mock.calls[0][2]).toEqual([IMAGE]);

    const msgs = (await db.query<{ text: string; channel: string }>(
      `select text, channel from messages where id = any($1) order by sent_at`, [res.map((r) => r.message_id)])).rows;
    expect(msgs.every((m) => m.channel === "screenshot")).toBe(true);
    expect(msgs.map((m) => m.text)).toEqual(shot.expected.map((e: { text: string }) => e.text));
    expect(await count(`select count(*) as n from messages where text like 'Waalaikumsalam%'`)).toBe(0);
  });

  it("a screenshot of only seller confirmations creates no order from the seller's words", async () => {
    const shot = fx("screenshots", "seller-confirms.json");
    const chat = { ...fx("ilmu", "question.json").ai, label: "other", draft: "" };
    vi.mocked(callJson).mockResolvedValueOnce(shot.read).mockResolvedValueOnce(chat);
    const before = await count(`select count(*) as n from orders`);

    const res = await importScreenshot(KUIH, IMAGE, db, shot.options);
    expect(res).toHaveLength(1);
    expect(vi.mocked(callJson)).toHaveBeenCalledTimes(2); // the read + "Yes confirm" only
    expect(vi.mocked(callJson).mock.calls[1][0]).toContain("Yes confirm");
    expect(await count(`select count(*) as n from orders`)).toBe(before);
    expect(await count(`select count(*) as n from messages where text like '%kuih lapis 5%' or text like 'Tukar%'`)).toBe(0);
  });

  it("unclear bubbles go to needs a look without an AI call", async () => {
    const shot = fx("screenshots", "cut-off.json");
    const chat = { ...fx("ilmu", "question.json").ai, label: "other", draft: "" };
    vi.mocked(callJson).mockResolvedValueOnce(shot.read).mockResolvedValueOnce(chat);

    const res = await importScreenshot(KUIH, IMAGE, db, shot.options);
    expect(res.map((r) => [r.status, r.review_reason])).toEqual([
      ["needs_review", "unclear_bubble"], ["needs_review", "unclear_bubble"], ["processed", null],
    ]);
    expect(vi.mocked(callJson)).toHaveBeenCalledTimes(2);
    expect(await one(`select status from messages where id = $1`, [res[0].message_id])).toEqual({ status: "needs_review" });
  });

  it("invalid AI output -> the screenshot itself is stored as needs_review", async () => {
    vi.mocked(callJson).mockRejectedValueOnce(new AiInvalid("not json"));
    const res = await importScreenshot(KUIH, IMAGE, db, { date: "2026-12-01", sender: "Aina" });
    expect(res).toEqual([expect.objectContaining({ status: "needs_review", review_reason: "invalid_ai_output", order_id: null })]);
    expect(await one(`select status, image_path, channel from messages where id = $1`, [res[0].message_id]))
      .toEqual({ status: "needs_review", image_path: IMAGE, channel: "screenshot" });
  });

  it("ILMU paused -> the screenshot is stored as ai_paused", async () => {
    vi.mocked(callJson).mockRejectedValueOnce(new AiPaused("rate_limit"));
    const res = await importScreenshot(KUIH, IMAGE, db, { date: "2026-12-01" });
    expect(res[0]).toMatchObject({ status: "ai_paused", review_reason: "rate_limit" });
  });

  it("two sender-less screenshots go to two customers, never a shared 'unknown'", async () => {
    vi.mocked(callJson)
      .mockRejectedValueOnce(new AiPaused("rate_limit"))
      .mockResolvedValueOnce({ contact: null, bubbles: [{ side: "left", text: "nak 2", time: "9:01 pm", clear: false }] });
    const a = await importScreenshot(KUIH, IMAGE, db, { date: "2026-12-01" });
    const b = await importScreenshot(KUIH, IMAGE, db, { date: "2026-12-01" });
    const ids = [a[0].message_id, b[0].message_id];
    expect(await count(`select count(distinct customer_id) as n from messages where id = any($1::uuid[])`, [ids])).toBe(2);
    expect(await count(`select count(*) as n from customers where display_name = 'unknown'`)).toBe(0);
  });
});
