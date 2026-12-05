// P09 Try demo: sample chats for the two seed shops, and the messages the demo feeds to processMessage. Pure.
import { splitPaste } from "./paste";
import type { NormalizedMessage } from "./schemas";

/** What a seller would paste from WhatsApp, per seed shop name. Pickups are "esok" so they land on Tonight. */
export const SAMPLE_CHATS: Record<string, string> = {
  "Kuih Kak Ani": [
    "[2/12, 8:01 pm] Nurul: Salam kak, nak order seri muka 2 kotak untuk esok petang boleh?",
    "[2/12, 8:14 pm] Zul: Kak karipap 3 bungkus ye, ambil esok pagi pukul 9",
    "[2/12, 8:20 pm] Mei Ling: Hi kak, can I get 2 kotak kuih lapis tomorrow 5pm? Transfer ok",
    "[2/12, 8:42 pm] Rahim: Kak esok ada seri muka? Nak 1 kotak, COD",
  ].join("\n"),
  "Bundle Ayu": [
    "[2/12, 8:03 pm] Siti: Sis nak tudung sarung hitam 1, ambil esok",
    "[2/12, 8:11 pm] Aisyah: Kemeja putih L ada lagi? Nak 1 ya, esok COD",
    "[2/12, 8:30 pm] Nadia: Sis seluar slack kelabu 1 helai, esok petang saya ambil",
    "[2/12, 8:47 pm] Liyana: Bawal krim tu warna dia lembut tak sis?",
  ].join("\n"),
};

/** A Google Form responses sheet as the seller would download it, per seed shop name. Pickups are "esok". */
export const SAMPLE_FORM_CSV: Record<string, string> = {
  "Kuih Kak Ani": [
    "Cap masa,Nama,No. telefon,E-mel,Pesanan,Tarikh ambil,Cara bayar,Nota",
    "4/12/2026 20:05:11,Farah,0123344556,farah@example.com,Seri muka 2 kotak,Esok petang,COD,",
    '4/12/2026 20:18:40,Hakim,0197788990,hakim@example.com,"Karipap 4 bungkus, kuih lapis 1 kotak",Esok pagi 9,Transfer,Karipap pedas sikit',
    "4/12/2026 20:33:02,Jessica Tan,0162233445,,Kuih lapis 2 kotak,Esok 5pm,Transfer,",
    '4/12/2026 20:51:27,Pak Mat,0134455667,,Seri muka 1 kotak,Esok,COD,"Saya datang lepas Asar, ""tunggu"" ya"',
  ].join("\r\n"),
  "Bundle Ayu": [
    "Cap masa,Nama,No. telefon,E-mel,Pesanan,Tarikh ambil,Cara bayar,Saiz / warna",
    "4/12/2026 20:02:45,Amira,0112233445,amira@example.com,Tudung sarung 1,Esok,COD,Hitam",
    "4/12/2026 20:16:09,Syafiqah,0175566778,,Kemeja putih 1,Esok petang,Transfer,L",
    '4/12/2026 20:29:58,Nadia,0148899001,nadia@example.com,"Seluar slack 1 helai, tudung sarung 1",Esok 6pm,COD,"Seluar kelabu, tudung hitam"',
    "4/12/2026 20:44:13,Liyana,0193344112,,Bawal krim 2,Esok,Transfer,",
  ].join("\r\n"),
};

/** The shop's sample chat as paste messages, one minute apart and ending a minute before `now`. */
export function sampleMessages(shopName: string, now: Date): NormalizedMessage[] {
  const parts = splitPaste(SAMPLE_CHATS[shopName] ?? "");
  // shortcut: the raw WhatsApp stamps are ignored; real paste import resolves them (P06a), the demo only needs "recent"
  return parts.map((p, i) => ({
    sender: p.sender,
    text: p.text,
    sent_at: new Date(now.getTime() - (parts.length - i) * 60_000).toISOString(),
    channel: "paste",
  }));
}

/** A message typed on the demo's fake phone. Simulated: shown with a label, never counted. */
export function simulatorMessage(text: string, now: Date): NormalizedMessage {
  return { sender: "Demo customer", text, sent_at: now.toISOString(), channel: "simulator" };
}

/** Tomorrow's date in Malaysia (UTC+8, no DST) as YYYY-MM-DD: the day Tonight prepares for. */
export function tomorrowMY(now: Date): string {
  return new Date(now.getTime() + 8 * 3600_000 + 86_400_000).toISOString().slice(0, 10);
}

/** Today's date in Malaysia (UTC+8) as YYYY-MM-DD. */
const todayMY = (t: number) => new Date(t + 8 * 3600_000).toISOString().slice(0, 10);

/** True when a demo copy was cloned before today in Malaysia: its seed orders are dated for the clone day, so Tonight is empty. */
export function isStaleCopy(expiresAt: string | null, now: Date): boolean {
  if (!expiresAt) return false;
  // clone_demo_shop sets expires_at = clone time + 24 h
  return todayMY(Date.parse(expiresAt) - 86_400_000) < todayMY(now.getTime());
}

export type ErrorLang = "ms" | "en";
export type AiBannerKind = "no_credit" | "ai_paused" | null;

export type ApiErrorBody = {
  error?: string;
  code?: string;
  reason?: string;
};

/** Turn an API error status + JSON body into clear, actionable seller copy (402, ai_paused, bad input, network). */
export function formatApiError(status: number, body: ApiErrorBody | null | undefined, lang: ErrorLang = "en"): string {
  const code = body?.code ?? body?.reason ?? "";
  if (status === 402 || code === "no_credit") {
    return lang === "ms"
      ? "Kredit AI sudah habis. Mesej dan tetapan anda masih disimpan — cuba lagi nanti."
      : "AI credit used up. Your messages and edits are still saved — try again later.";
  }
  if (status === 429 || status === 503 || code === "ai_paused" || code === "rate_limit" || code === "timeout") {
    return lang === "ms"
      ? "AI berhenti sekejap. Mesej anda masih disimpan — cuba lagi sebentar lagi."
      : "AI is temporarily paused. Your messages are still saved — try again in a moment.";
  }
  if (status === 400 || status === 422) {
    if (body?.error && body.error.trim()) return body.error.trim();
    return lang === "ms"
      ? "Sila semak maklumat yang diisi dan cuba lagi."
      : "Please check your input and try again.";
  }
  if (status === 401 || status === 403) {
    return lang === "ms"
      ? "Sesi tamat. Muat semula halaman dan cuba lagi."
      : "Your session expired. Reload the page and try again.";
  }
  if (status === 404) {
    return lang === "ms"
      ? "Kedai tidak dijumpai. Cuba muat semula atau set semula demo."
      : "Shop not found. Try reloading or resetting the demo.";
  }
  if (status === 0) {
    return lang === "ms"
      ? "Tiada sambungan internet. Semak rangkaian anda dan cuba lagi."
      : "No internet connection. Check your connection and try again.";
  }
  return lang === "ms"
    ? "Ada masalah sementara pada pelayan. Sila cuba lagi."
    : "Something went wrong on our side. Please try again.";
}

/** Detect whether any message/result is paused due to 402 (no_credit) or transient ai_paused. */
export function detectAiBanner(
  items: ReadonlyArray<{ status?: string | null; review_reason?: string | null; ai_json?: { reason?: string | null } | null }>,
): AiBannerKind {
  let paused = false;
  for (const item of items) {
    if (item.status !== "ai_paused") continue;
    const reason = item.review_reason ?? item.ai_json?.reason ?? null;
    if (reason === "no_credit") return "no_credit";
    paused = true;
  }
  return paused ? "ai_paused" : null;
}

/** Simulator chat rows with each waiting draft's text swapped for the app's version (DB prices, total, pickup). */
export function withDraftText<M extends { id: string; text: string | null }>(rows: M[], drafts: { id: string; text: string }[]): M[] {
  const text = new Map(drafts.map((d) => [d.id, d.text]));
  return rows.map((m) => (text.has(m.id) ? { ...m, text: text.get(m.id)! } : m));
}

type StepMsg = { id: string; direction: string; channel: string; label?: string | null };
/** Chat → Order → Approve ticks from what the visitor did in this shop (phone and CSV rows), never the seeded inbox and
 *  plan, so they start clear after a reset or reload (#190). Approve is local only, so it comes from the page. */
export function demoSteps(phone: StepMsg[], inbox: StepMsg[], approved: { has(id: string): boolean }): [boolean, boolean, boolean] {
  const mine = [...phone.filter((m) => m.direction === "in"), ...inbox.filter((m) => m.channel === "form")];
  return [mine.length > 0, mine.some((m) => m.label === "order" || m.label === "change"), phone.some((m) => approved.has(m.id))];
}
