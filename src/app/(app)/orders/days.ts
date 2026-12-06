// Live orders grouped by pickup day in Malaysia time, for the day columns. Presentation only: no business rules.
import type { Lang } from "@/lib/strings";
import type { OrderView } from "./orders";

const TZ = "Asia/Kuala_Lumpur";
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });

export type DayGroup = {
  /** "2026-12-05", or null for orders with no pickup yet. */
  key: string | null;
  /** 0 today, 1 tomorrow, -1 yesterday …; null when there is no pickup. */
  offset: number | null;
  orders: (OrderView & { late: boolean })[];
  total: number;
};

/** Groups keep the loader's order (earliest pickup first), so late pickups are already at the top. */
export function byPickupDay(orders: OrderView[], now: Date): DayGroup[] {
  const today = Date.parse(`${dayKey(now)}T00:00:00Z`);
  const groups = new Map<string | null, DayGroup>();
  for (const o of orders) {
    const key = o.pickupAt ? dayKey(new Date(o.pickupAt)) : null;
    let g = groups.get(key);
    if (!g) {
      g = { key, offset: key ? Math.round((Date.parse(`${key}T00:00:00Z`) - today) / 86_400_000) : null, orders: [], total: 0 };
      groups.set(key, g);
    }
    g.orders.push({ ...o, late: !!o.pickupAt && Date.parse(o.pickupAt) < now.getTime() });
    g.total = Math.round(g.total * 100 + o.total * 100) / 100; // sen, no float drift
  }
  // shortcut: relies on loadOrderCards sorting by pickup_at nulls last; resort here if that ever changes.
  return [...groups.values()];
}

/** "8:30 PG" in the seller's language; null for a date-only pickup (00:00, see tidyPickup), never "12:00 am". */
export function pickupTime(iso: string, lang: Lang): string | null {
  if (new Date(iso).toLocaleTimeString("en-GB", { timeZone: TZ }).startsWith("00:00")) return null;
  return new Date(iso).toLocaleTimeString(lang === "ms" ? "ms-MY" : "en-MY", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
}

/** "Sab 6 Dis" for a Malaysia day key. */
export function dayName(key: string, lang: Lang): string {
  return new Date(`${key}T12:00:00+08:00`).toLocaleDateString(lang === "ms" ? "ms-MY" : "en-MY", {
    timeZone: TZ, weekday: "short", day: "numeric", month: "short",
  });
}
