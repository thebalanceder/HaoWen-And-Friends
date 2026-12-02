// Pure unit tests for the change-target rule in orders.ts.
import { describe, expect, it } from "vitest";
import { asksOrderStatus, pickTarget, type OpenOrder } from "@/lib/orders";

const live = { status: "open", pay_status: "unpaid" };
const A: OpenOrder = { id: "a", day: "2026-12-05", lines: [{ item_id: "kuih", qty: 2 }], ...live };
const B: OpenOrder = { id: "b", day: "2026-12-06", lines: [{ item_id: "karipap", qty: 1 }], ...live };

describe("asksOrderStatus", () => {
  it.each(["Kak, order saya dah siap?", "order sy bila siap ye?", "where is my order?", "pesanan saya siap ke?"])(
    "own order: %s", (t) => expect(asksOrderStatus(t)).toBe(true));
  it.each(["Nak order, ada kuih apa hari ni?", "Boleh order kuih lapis? Berapa harga?", "Macam mana nak buat tempahan?",
    "Bila boleh ambil kalau order sekarang?", "ada kuih apa hari ni?"])(
    "not own order: %s", (t) => expect(asksOrderStatus(t)).toBe(false));
});

describe("pickTarget", () => {
  it("wrong day but the item is in only one order -> that order (#46)", () => {
    expect(pickTarget([A, B], { itemId: "kuih", day: "2026-12-07" })).toEqual({ id: "a" });
  });

  it("wrong day and the item is in several orders -> still ambiguous", () => {
    const B2 = { ...B, lines: [{ item_id: "kuih", qty: 1 }] };
    expect(pickTarget([A, B2], { itemId: "kuih", day: "2026-12-07" })).toEqual({ candidates: ["a", "b"] });
  });

  it("item + day both match one order -> it", () => {
    expect(pickTarget([A, B], { itemId: "karipap", day: "2026-12-06" })).toEqual({ id: "b" });
  });
});
