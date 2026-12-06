// Cancel through the bot (Tee, run 7): "cancel" or the Cancel order button. Received -> Yes/No, Yes cancels;
// Preparing or later -> a cancel request in Needs a look the seller accepts. Telegram is mocked; DB is PGlite.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CANCEL_BUTTON, handleTelegramUpdate, TelegramUpdate } from "@/lib/channels/telegram";
import { resolveChange } from "@/lib/orderActions";

const SHOP = "a0000000-0000-4000-8000-000000000001";
const ORDER = "f0000000-0000-4000-8000-000000000001"; // seed: 1 Karipap + 2 Kuih lapis, from message e…01
const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;
const at = (id: number, text: string) =>
  TelegramUpdate.parse({ update_id: id, message: { message_id: id, chat: { id: 777001 }, date: 1764720000 + id, text } });

describe("cancel through the bot", () => {
  let db: PGlite;
  let send: ReturnType<typeof vi.fn<(chat: string, text: string, extra?: unknown) => Promise<unknown>>>;
  const process = vi.fn();
  const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
  const status = async () => (await one<{ status: string }>(`select status from orders where id = $1`, [ORDER]))!.status;
  const say = (id: number, text: string) => handleTelegramUpdate(SHOP, at(id, text), db, { send, process });
  const lastText = () => send.mock.calls.at(-1)![1] as string;

  beforeEach(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_STUB);
    await db.exec(readFileSync("supabase/schema.sql", "utf8"));
    await db.exec(readFileSync("supabase/seed.sql", "utf8"));
    // the seeded order's customer is on Telegram, named, and this is their only live order
    const c = (await one<{ customer_id: string }>(`select customer_id from orders where id = $1`, [ORDER]))!.customer_id;
    await db.query(`update customers set channel = 'telegram', channel_ref = '777001', display_name = 'Aina' where id = $1`, [c]);
    await db.query(`update orders set status = 'done' where customer_id = $1 and id <> $2`, [c, ORDER]);
    await db.query(`update orders set status = 'open', stage = 'received', created_at = now() where id = $1`, [ORDER]);
    send = vi.fn().mockResolvedValue({ ok: true });
    process.mockReset();
  }, 60_000);

  it("Received: asks Yes/No with the order, Yes cancels it and the waiting confirmation draft is dropped", async () => {
    expect(await say(1, CANCEL_BUTTON)).toMatchObject({ kind: "cancel", step: "asked" });
    expect(lastText()).toBe("Batalkan 1 × Karipap, 2 × Kuih lapis (RM28.00)? / Cancel 1 × Karipap, 2 × Kuih lapis (RM28.00)?");
    expect(send.mock.calls.at(-1)![2]).toMatchObject({ reply_markup: { one_time_keyboard: true } });
    expect(await status()).toBe("open");
    expect(await say(2, "Ya / Yes")).toMatchObject({ kind: "cancel", step: "cancelled" });
    expect(await status()).toBe("cancelled");
    expect(lastText()).toMatch(/^Pesanan dibatalkan \/ Order cancelled: 1 × Karipap/);
    expect(await one(`select count(*)::int as n from messages where reply_to = 'e0000000-0000-4000-8000-000000000001' and status = 'draft'`))
      .toEqual({ n: 0 });
    expect(await one(`select count(*)::int as n from activity_log where entity_id = $1 and kind = 'order_cancelled'`, [ORDER]))
      .toEqual({ n: 1 }); // undoable like a seller cancel
    expect(process).not.toHaveBeenCalled();
  });

  it("No keeps the order; any other message after the question is handled as usual", async () => {
    await say(1, "cancel");
    expect(await say(2, "tidak")).toMatchObject({ step: "kept" });
    expect(await status()).toBe("open");
    await say(3, "batal");
    process.mockResolvedValue({ message_id: null, status: "processed", ai: null, order_id: null, review_reason: null, candidate_order_ids: [] });
    expect(await say(4, "ok nak tambah 2 karipap")).toMatchObject({ kind: "message" }); // not a yes
    expect(await status()).toBe("open");
    expect(await say(5, "ya")).toMatchObject({ kind: "message" }); // the question is gone
    expect(await status()).toBe("open");
  });

  it("Preparing: no Yes/No; a cancel request goes to Needs a look, and the seller's Accept cancel cancels it", async () => {
    await db.query(`update orders set stage = 'preparing' where id = $1`, [ORDER]);
    expect(await say(1, "/cancel")).toMatchObject({ step: "requested" });
    expect(lastText()).toMatch(/seller has to agree/);
    expect(await status()).toBe("open");
    const m = (await one<{ id: string; ai_json: { reason: string; candidate_order_ids: string[] } }>(
      `select id, ai_json from messages where status = 'needs_review' and label = 'cancel' and text = '/cancel'`))!;
    expect(m.ai_json).toMatchObject({ reason: "cancel_request", candidate_order_ids: [ORDER] });
    expect(await resolveChange(db, SHOP, m.id, ORDER)).toMatchObject({ status: "processed" });
    expect(await status()).toBe("cancelled");
    // the outcome waits as a draft for the seller's tap (sent through the bot on Approve)
    expect(await one(`select count(*)::int as n from messages where reply_to = $1 and status = 'draft'`, [m.id])).toEqual({ n: 1 });
  });

  it("no live order: says so", async () => {
    await db.query(`update orders set status = 'done' where id = $1`, [ORDER]);
    expect(await say(1, "cancel order")).toMatchObject({ step: "none" });
    expect(lastText()).toMatch(/no open order/);
  });
});
