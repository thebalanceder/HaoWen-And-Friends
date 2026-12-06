// Order tracker steps and notice wording. Pure: safe in client components (tracker.ts holds the DB and send code).
import type { Lang } from "./strings";

export const STAGES = ["received", "preparing", "ready"] as const;
export type Stage = (typeof STAGES)[number];
export type Track = Stage | "collected" | "cancelled";
export const TRACKS: Track[] = [...STAGES, "collected", "cancelled"];

/** The one status the seller and customer see. */
export function trackOf(status: string, stage: Stage): Track {
  return status === "done" ? "collected" : status === "cancelled" ? "cancelled" : stage;
}

/** The step one tap moves to; null once collected or cancelled. */
export function nextTrack(t: Track): Track | null {
  return t === "received" ? "preparing" : t === "preparing" ? "ready" : t === "ready" ? "collected" : null;
}

/** How a status notice reaches this customer. WhatsApp-type chats go out from the seller's phone (copy + wa.me). */
export type NoticeChannel = "telegram" | "whatsapp" | "email" | "none";
export function noticeChannel(c: { channel: string; email: string | null }): NoticeChannel {
  if (c.channel === "telegram") return "telegram";
  if (c.channel === "form") return c.email ? "email" : "none";
  if (c.channel === "simulator") return "none";
  return "whatsapp"; // paste, screenshot, export
}

const WORDS: Record<Track, Record<Lang, string>> = {
  received: { ms: "Tempahan diterima", en: "Order received" },
  preparing: { ms: "Sedang disediakan", en: "Being prepared" },
  ready: { ms: "Sedia untuk diambil", en: "Ready for pickup" },
  collected: { ms: "Sudah diambil. Terima kasih!", en: "Collected. Thank you!" },
  cancelled: { ms: "Dibatalkan", en: "Cancelled" },
};
export const trackWord = (t: Track, lang: Lang) => WORDS[t][lang];

/** The live site, for links customers get. Vercel sets VERCEL_PROJECT_PRODUCTION_URL; SITE_URL overrides it. */
export function siteUrl(): string {
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return (process.env.SITE_URL || (prod ? `https://${prod}` : "http://localhost:3000")).replace(/\/$/, "");
}
export const trackUrl = (token: string) => `${siteUrl()}/track/${token}`;

/** The editable notice the seller starts from. */
export function noticeText(o: { customer: string; shop: string; track: Track; url: string }, lang: Lang): string {
  return lang === "ms"
    ? `Salam ${o.customer}, status tempahan anda dari ${o.shop}: ${trackWord(o.track, "ms")}.\nSemak di sini: ${o.url}`
    : `Hi ${o.customer}, your order from ${o.shop} is now: ${trackWord(o.track, "en")}.\nTrack it here: ${o.url}`;
}

