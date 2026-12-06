// Order tracker on real Postgres (PGlite + schema.sql + seed.sql): steps, notices per channel, the public track view.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  advanceOrder, loadTrack, nextTrack, noticeChannel, noticeText, pickupPlace, saveFormEmails, sendNotice, trackOf, type NoticeDeps,
} from "@/lib/tracker";
import { undo } from "@/lib/undo";

const KUIH = "a0000000-0000-4000-8000-000000000001";
const OTHER_SHOP = "a0000000-0000-4000-8000-000000000051";
const AINA = "d0000000-0000-4000-8000-000000000001";
const AINA_ORDER = "f0000000-0000-4000-8000-000000000002"; // open, seri muka x2
const AINA_CANCELLED = "f0000000-0000-4000-8000-000000000003";
const OTHER_ORDER = "f0000000-0000-4000-8000-000000000051"; // another shop's open order

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
`;

let db: PGlite;
const one = async <T = any>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const row = (id: string) => one<{ status: string; stage: string; track_token: string }>(`select status, stage, track_token from orders where id = $1`, [id]);
const tg = vi.fn(async (_chat: string, _text: string) => ({}));
const deps = (ready = true) => ({ telegram: vi.fn(async () => tg), email: vi.fn(async () => ({})), emailReady: () => ready }) satisfies NoticeDeps;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync("supabase/schema.sql", "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
}, 60_000);
afterEach(async () => { tg.mockClear(); await db?.close(); });

describe("status steps", () => {
  it("Received → Preparing → Ready → Collected, nothing after Collected or Cancelled", () => {
    expect(["received", "preparing", "ready", "collected", "cancelled"].map((t) => nextTrack(t as never)))
      .toEqual(["preparing", "ready", "collected", null, null]);
    expect(trackOf("open", "ready")).toBe("ready");
    expect(trackOf("over_capacity", "received")).toBe("received");
    expect(trackOf("done", "ready")).toBe("collected");
    expect(trackOf("cancelled", "preparing")).toBe("cancelled");
  });

  it("one tap per step; the last tap marks it collected through markDone (undoable)", async () => {
    expect((await row(AINA_ORDER)).stage).toBe("received");
    expect(await advanceOrder(db, KUIH, AINA_ORDER)).toBe("preparing");
    expect(await advanceOrder(db, KUIH, AINA_ORDER)).toBe("ready");
    expect(await advanceOrder(db, KUIH, AINA_ORDER)).toBe("collected");
    expect(await row(AINA_ORDER)).toMatchObject({ status: "done", stage: "ready" });
    const log = await one<{ id: number }>(`select id from activity_log where kind = 'order_done' and entity_id = $1`, [AINA_ORDER]);
    await undo(db, KUIH, log.id);
    expect(await row(AINA_ORDER)).toMatchObject({ status: "open", stage: "ready" }); // back to Ready
  });

  it("a status step can be undone, one step at a time, and the track link stays the same (#207)", async () => {
    const token = (await row(AINA_ORDER)).track_token;
    await advanceOrder(db, KUIH, AINA_ORDER);
    await advanceOrder(db, KUIH, AINA_ORDER);
    const steps = (await db.query<{ id: number }>(
      `select id from activity_log where kind = 'order_stage' and entity_id = $1 order by id desc`, [AINA_ORDER])).rows;
    expect(steps).toHaveLength(2);
    await undo(db, KUIH, steps[0].id);
    expect(await row(AINA_ORDER)).toMatchObject({ status: "open", stage: "preparing", track_token: token });
    await undo(db, KUIH, steps[1].id);
    expect(await row(AINA_ORDER)).toMatchObject({ status: "open", stage: "received", track_token: token });
  });

  it("undoing a status step moves the stage back only; a payment made after the step stays Paid", async () => {
    await advanceOrder(db, KUIH, AINA_ORDER); // Preparing, still unpaid
    await db.query(`update orders set pay_status = 'paid' where id = $1`, [AINA_ORDER]); // the slip matches
    const step = await one<{ id: number }>(`select id from activity_log where kind = 'order_stage' and entity_id = $1`, [AINA_ORDER]);
    await undo(db, KUIH, step.id);
    expect(await one(`select stage, pay_status from orders where id = $1`, [AINA_ORDER])).toEqual({ stage: "received", pay_status: "paid" });
  });

  it("refuses closed orders, other shops' orders and bad ids", async () => {
    await expect(advanceOrder(db, KUIH, AINA_CANCELLED)).rejects.toThrow();
    await expect(advanceOrder(db, KUIH, OTHER_ORDER)).rejects.toThrow();
    await expect(advanceOrder(db, KUIH, "nope")).rejects.toThrow();
    expect((await row(OTHER_ORDER)).stage).toBe("received");
  });
});

describe("notices", () => {
  it("pick the customer's channel", () => {
    expect(noticeChannel({ channel: "telegram", email: null })).toBe("telegram");
    expect(noticeChannel({ channel: "paste", email: null })).toBe("whatsapp");
    expect(noticeChannel({ channel: "export", email: null })).toBe("whatsapp");
    expect(noticeChannel({ channel: "form", email: "a@b.co" })).toBe("email");
    expect(noticeChannel({ channel: "form", email: null })).toBe("none");
    expect(noticeChannel({ channel: "simulator", email: null })).toBe("none");
  });

  it("text carries the status and the track link", () => {
    const text = noticeText({ customer: "Aina", shop: "Kuih Kak Ani", track: "ready", url: "https://x/track/t" }, "en");
    expect(text).toContain("Ready for pickup");
    expect(text).toContain("https://x/track/t");
    expect(noticeText({ customer: "Aina", shop: "K", track: "preparing", url: "u" }, "ms")).toContain("Sedang disediakan");
  });

  it("Ready for pickup is a collect reminder: items, total, where and when, unpaid amount, link; in the customer's language", () => {
    const ready = { items: "2 × Karipap", total: 16, paid: false, place: "Taman Melati", pickup: "Sab, 5 Dis, 10:00 PG" };
    expect(noticeText({ customer: "Aina", shop: "Dapur", track: "ready", url: "https://x/track/t", ready }, "ms")).toBe(
      "Salam Aina, order anda dari Dapur dah siap! 2 × Karipap (RM16.00).\nAmbil di: Taman Melati, Sab, 5 Dis, 10:00 PG.\n" +
      "Belum bayar: RM16.00.\nJejak: https://x/track/t");
    const en = noticeText({ customer: "Aina", shop: "Dapur", track: "ready", url: "u", ready: { ...ready, paid: true, place: null } }, "en");
    expect(en).toBe("Hi Aina, your order from Dapur is ready! 2 × Karipap (RM16.00).\nPick up at: Sab, 5 Dis, 10:00 PG.\nTrack: u");
    // other steps keep the short notice
    expect(noticeText({ customer: "Aina", shop: "Dapur", track: "preparing", url: "u", ready }, "en")).toContain("Being prepared");
    expect(pickupPlace(["Halal", "Pickup: Taman Melati, Kajang", "COD"])).toBe("Taman Melati, Kajang");
    expect(pickupPlace(["Ambil di rumah, Seksyen 7"])).toBe("rumah, Seksyen 7");
    expect(pickupPlace(["Halal"])).toBeNull();
  });

  it("Telegram customer: through the bot to their chat id", async () => {
    await db.query(`update customers set channel = 'telegram', channel_ref = '777' where id = $1`, [AINA]);
    const d = deps();
    expect(await sendNotice(db, KUIH, AINA_ORDER, " Ready! ", d)).toEqual({ ok: true, via: "telegram" });
    expect(d.telegram).toHaveBeenCalledWith(db, KUIH);
    expect(tg).toHaveBeenCalledWith("777", "Ready!");
    expect(d.email).not.toHaveBeenCalled();
  });

  it("form customer: by email; without RESEND env it says email is off and sends nothing", async () => {
    await db.query(`update customers set channel = 'form', email = 'aina@example.com' where id = $1`, [AINA]);
    const d = deps();
    expect(await sendNotice(db, KUIH, AINA_ORDER, "Ready", d)).toEqual({ ok: true, via: "email" });
    expect(d.email).toHaveBeenCalledWith("aina@example.com", expect.stringContaining("Kuih Kak Ani"), "Ready");
    const off = deps(false);
    expect(await sendNotice(db, KUIH, AINA_ORDER, "Ready", off)).toEqual({ ok: false, error: "email_off" });
    expect(off.email).not.toHaveBeenCalled();
  });

  it("WhatsApp customer, another shop's order or empty text: refused, nothing sent", async () => {
    const d = deps();
    expect(await sendNotice(db, KUIH, AINA_ORDER, "Ready", d)).toEqual({ ok: false, error: "refused" }); // seed Aina is paste
    expect(await sendNotice(db, KUIH, OTHER_ORDER, "Ready", d)).toEqual({ ok: false, error: "refused" });
    await db.query(`update customers set channel = 'telegram', channel_ref = '777' where id = $1`, [AINA]);
    expect(await sendNotice(db, KUIH, AINA_ORDER, "  ", d)).toEqual({ ok: false, error: "refused" });
    expect(tg).not.toHaveBeenCalled();
  });

  it("Telegram goes through the shop's own bot when connected, else the shared bot", async () => {
    await db.query(`update customers set channel = 'telegram', channel_ref = '777' where id = $1`, [AINA]);
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "SHARED");
    const f = vi.fn(async (_url: string, _init?: unknown) => new Response("{}"));
    vi.stubGlobal("fetch", f);
    try {
      await sendNotice(db, KUIH, AINA_ORDER, "Ready");
      await db.query(`insert into shop_bots (shop_id, bot_token, bot_username, bot_name, webhook_secret) values ($1, 'OWN', 'kuih_bot', 'Kuih', 's')`, [KUIH]);
      await sendNotice(db, KUIH, AINA_ORDER, "Ready");
      // a customer who wrote to the shared bot is answered there, even after the seller connects their own bot
      await db.query(`update customers set telegram_bot = 'shared' where id = $1`, [AINA]);
      await sendNotice(db, KUIH, AINA_ORDER, "Ready");
      await db.query(`update customers set telegram_bot = 'own' where id = $1`, [AINA]);
      await sendNotice(db, KUIH, AINA_ORDER, "Ready");
      expect(f.mock.calls.map(([url]) => String(url))).toEqual([
        "https://api.telegram.org/botSHARED/sendMessage", "https://api.telegram.org/botOWN/sendMessage",
        "https://api.telegram.org/botSHARED/sendMessage", "https://api.telegram.org/botOWN/sendMessage",
      ]);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("a send failure is reported, not thrown", async () => {
    await db.query(`update customers set channel = 'telegram', channel_ref = '777' where id = $1`, [AINA]);
    const d = { ...deps(), telegram: vi.fn(async () => async () => { throw new Error("403"); }) };
    expect(await sendNotice(db, KUIH, AINA_ORDER, "Ready", d)).toEqual({ ok: false, error: "failed" });
  });
});

describe("CSV emails", () => {
  it("land on the shop's form customer by sender; bad addresses and other channels untouched", async () => {
    await db.query(`insert into customers (shop_id, display_name, channel, channel_ref) values ($1, 'Ali', 'form', 'Ali'), ($1, 'Siti', 'form', 'Siti'), ($2, 'Ali', 'form', 'Ali')`, [KUIH, OTHER_SHOP]);
    await saveFormEmails(db, KUIH, [{ sender: "Ali", email: "ali@example.com" }, { sender: "Siti", email: "not an email" }, { sender: "Aina", email: "x@y.co" }]);
    const emails = (await db.query<{ shop_id: string; channel_ref: string; email: string | null }>(
      `select shop_id, channel_ref, email from customers where channel_ref in ('Ali', 'Siti', 'Aina') order by shop_id, channel_ref`)).rows;
    expect(emails).toEqual([
      { shop_id: KUIH, channel_ref: "Aina", email: null },
      { shop_id: KUIH, channel_ref: "Ali", email: "ali@example.com" },
      { shop_id: KUIH, channel_ref: "Siti", email: null },
      { shop_id: OTHER_SHOP, channel_ref: "Ali", email: null },
    ]);
  });
});

describe("public track view", () => {
  const leaks = async (v: unknown, skip: string[] = []) => {
    const json = JSON.stringify(v);
    const people = (await db.query<{ display_name: string; phone: string | null }>(`select display_name, phone from customers`)).rows;
    for (const c of people) {
      if (!skip.includes(c.display_name)) expect(json).not.toContain(c.display_name);
      if (c.phone) expect(json).not.toContain(c.phone);
    }
    expect(json).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/); // no ids or tokens
  };

  it("order token: only that order (shop, its items, pickup, status), no customer data", async () => {
    await advanceOrder(db, KUIH, AINA_ORDER);
    const v = await loadTrack(db, (await row(AINA_ORDER)).track_token);
    expect(v?.shop).toBe("Kuih Kak Ani");
    expect(v?.orders).toHaveLength(1);
    expect(v!.orders[0].track).toBe("preparing");
    expect(Object.keys(v!.orders[0]).sort()).toEqual(["lines", "pay", "pickupAt", "total", "track"]);
    expect(v!.orders[0]).toMatchObject({ pay: "unpaid", total: expect.any(Number) });
    expect(v?.bot).toBeNull(); // the seed shop has no own bot
    const mine = (await db.query<{ name: string }>(`select i.name from order_lines l join items i on i.id = l.item_id where l.order_id = $1 order by 1`, [AINA_ORDER])).rows.map((r) => r.name);
    expect(v!.orders[0].lines.map((l) => l.item)).toEqual(mine);
    await leaks(v);
  });

  it("customer token: that customer's orders only, never another customer's", async () => {
    const tok = (await one<{ track_token: string }>(`select track_token from customers where id = $1`, [AINA])).track_token;
    const v = await loadTrack(db, tok);
    const theirs = (await one<{ n: number }>(`select count(*)::int n from orders where customer_id = $1`, [AINA])).n;
    expect(v!.orders).toHaveLength(theirs);
    expect(v!.orders.map((o) => o.track)).toContain("cancelled");
    await leaks(v);
  });

  it("unknown or malformed token: nothing", async () => {
    expect(await loadTrack(db, "00000000-0000-4000-8000-000000000000")).toBeNull();
    expect(await loadTrack(db, "' or 1=1 --")).toBeNull();
  });

  it("every order and customer gets its own token", async () => {
    for (const t of ["orders", "customers"]) {
      const r = await one<{ n: number; d: number }>(`select count(*)::int n, count(distinct track_token)::int d from ${t}`);
      expect(r.n).toBeGreaterThan(1);
      expect(r.d).toBe(r.n);
    }
  });
});
