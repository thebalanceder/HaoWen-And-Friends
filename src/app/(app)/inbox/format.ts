// Times and money for the inbox, in Malaysia time and the seller's language.
import type { Lang } from "@/lib/strings";

const TZ = "Asia/Kuala_Lumpur";
const locale = (lang: Lang) => (lang === "ms" ? "ms-MY" : "en-MY");
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });

/** "9:05 PTG" today, "1 Dis, 9:05 PTG" on other days. */
export function when(iso: string, lang: Lang, now: Date): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString(locale(lang), { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  if (dayKey(d) === dayKey(now)) return time;
  return `${d.toLocaleDateString(locale(lang), { timeZone: TZ, day: "numeric", month: "short" })}, ${time}`;
}

/** Pickup: "Kha 3 Dis, 10:00 PG"; a date-only pickup (00:00, see tidyPickup) is just "Kha 3 Dis". */
export function pickup(iso: string, lang: Lang): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString(locale(lang), { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
  const time = d.toLocaleTimeString(locale(lang), { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  return d.toLocaleTimeString("en-GB", { timeZone: TZ }).startsWith("00:00") ? date : `${date}, ${time}`;
}

export const rm = (n: number) => `RM${n.toFixed(2)}`;

/** A Malaysia day "2026-12-03" → "Kha, 3 Dis". */
export function day(date: string, lang: Lang): string {
  return new Date(`${date}T12:00:00+08:00`).toLocaleDateString(locale(lang), {
    timeZone: TZ, weekday: "short", day: "numeric", month: "short",
  });
}
