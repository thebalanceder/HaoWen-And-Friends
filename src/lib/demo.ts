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
