// Reviews (Tee, run 7): asked once after the seller sends the Collected notice through Telegram; 1-5 stars, then an
// optional comment; skippable; shown as an average and the newest ones. Telegram is mocked; DB is PGlite.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleTelegramUpdate, TelegramUpdate } from "@/lib/channels/telegram";
import { loadReviews, SKIP, STAR_BUTTONS, starsOf } from "@/lib/reviews";
import { sendNotice, type NoticeDeps } from "@/lib/tracker";

const SHOP = "a0000000-0000-4000-8000-000000000001";
const ORDER = "f0000000-0000-4000-8000-000000000001";
const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;
const at = (id: number, text: string) =>
  TelegramUpdate.parse({ update_id: id, message: { message_id: id, chat: { id: 777001 }, date: 1764720000 + id, text } });

describe("reviews", () => {
  let db: PGlite;
  let customer: string;
  const tg = vi.fn<(chat: string, text: string, extra?: unknown) => Promise<unknown>>();
  const deps: NoticeDeps = { telegram: async () => tg, email: vi.fn(), emailReady: () => false };
  const process = vi.fn();
  const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
  const say = (id: number, text: string) => handleTelegramUpdate(SHOP, at(id, text), db, { send: tg, process });
  const review = () => one<{ stars: number | null; comment: string | null }>(`select stars, comment from reviews where order_id = $1`, [ORDER]);

  beforeEach(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_STUB);
    await db.exec(readFileSync("supabase/schema.sql", "utf8"));
    await db.exec(readFileSync("supabase/seed.sql", "utf8"));
    customer = (await one<{ customer_id: string }>(`select customer_id from orders where id = $1`, [ORDER]))!.customer_id;
    await db.query(`update customers set channel = 'telegram', channel_ref = '777001', display_name = 'Aina' where id = $1`, [customer]);
    tg.mockReset().mockResolvedValue({ ok: true });
    process.mockReset();
  }, 60_000);

  it("no ask until the order is Collected; then the Collected notice is followed by one stars question, never twice", async () => {
    await db.query(`update orders set status = 'open' where id = $1`, [ORDER]);
    await sendNotice(db, SHOP, ORDER, "Sedang disediakan", deps);
    expect(tg).toHaveBeenCalledTimes(1);
    expect(await review()).toBeUndefined();
    await db.query(`update orders set status = 'done' where id = $1`, [ORDER]);
    await sendNotice(db, SHOP, ORDER, "Sudah diambil. Terima kasih!", deps);
    expect(tg).toHaveBeenCalledTimes(3);
    expect(tg.mock.calls[2][1]).toMatch(/1 to 5 stars/);
    expect(tg.mock.calls[2][2]).toMatchObject({ reply_markup: { keyboard: [STAR_BUTTONS.map((text) => ({ text })), [{ text: SKIP }]] } });
    await sendNotice(db, SHOP, ORDER, "Terima kasih lagi", deps);
    expect(tg).toHaveBeenCalledTimes(4); // the notice only
  });

  it("stars, then a comment; stored on the order and shown as the average", async () => {
    await db.query(`update orders set status = 'done' where id = $1`, [ORDER]);
    await sendNotice(db, SHOP, ORDER, "Sudah diambil", deps);
    expect(await say(1, "⭐⭐⭐⭐")).toMatchObject({ kind: "review" });
    expect(await review()).toEqual({ stars: 4, comment: null });
    expect(tg.mock.calls.at(-1)![1]).toMatch(/Add a comment/);
    expect(await say(2, "Karipap sedap, rangup!")).toMatchObject({ kind: "review" });
    expect(await review()).toEqual({ stars: 4, comment: "Karipap sedap, rangup!" });
    expect(process).not.toHaveBeenCalled();
    expect(await loadReviews(db, SHOP)).toMatchObject({ count: 1, avg: 4, recent: [{ stars: 4, comment: "Karipap sedap, rangup!", customer: "Aina" }] });
    expect(await loadReviews(db, SHOP, customer)).toMatchObject({ count: 1 });
    // the next message is an ordinary one again
    process.mockResolvedValue({ message_id: null, status: "processed", ai: null, order_id: null, review_reason: null, candidate_order_ids: [] });
    expect(await say(3, "nak order lagi")).toMatchObject({ kind: "message" });
  });

  it("easy to skip: the Skip button, or just writing something else", async () => {
    await db.query(`update orders set status = 'done' where id = $1`, [ORDER]);
    await sendNotice(db, SHOP, ORDER, "Sudah diambil", deps);
    expect(await say(1, SKIP)).toMatchObject({ kind: "review" });
    expect(await review()).toEqual({ stars: null, comment: null });
    expect(await loadReviews(db, SHOP)).toMatchObject({ count: 0, avg: null });

    await db.query(`delete from reviews`);
    await sendNotice(db, SHOP, ORDER, "Sudah diambil", deps);
    process.mockResolvedValue({ message_id: null, status: "processed", ai: null, order_id: null, review_reason: null, candidate_order_ids: [] });
    expect(await say(2, "ada kuih lapis esok?")).toMatchObject({ kind: "message" });
    expect(await review()).toEqual({ stars: null, comment: null });
  });

  it("reads stars from buttons and numbers", () => {
    expect(STAR_BUTTONS.map(starsOf)).toEqual([1, 2, 3, 4, 5]);
    expect(starsOf("5")).toBe(5);
    expect(starsOf("3 bintang")).toBe(3);
    expect(starsOf("6")).toBeNull();
    expect(starsOf("sedap")).toBeNull();
  });
});
