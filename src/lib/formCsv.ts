// Google Form CSV import: the responses sheet (File > Download > CSV) becomes one message per row. Pure, no LLM.
import type { NormalizedMessage } from "./schemas";

/** Most new rows one import reads: each is a paid ILMU call inside the route's 60 s limit. */
export const MAX_CSV_ROWS = 200;

/** RFC 4180: quoted fields may hold commas, newlines and "" for a quote. Strips a BOM; accepts CRLF, LF or CR. */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (s[i + 1] === '"') (field += '"'), i++;
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push(field), (field = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field), rows.push(row), (row = []), (field = "");
    } else field += c;
  }
  if (field || row.length) row.push(field), rows.push(row);
  return rows.filter((r) => r.some((f) => f.trim()));
}

type Role = "time" | "name" | "phone" | "email" | "pickup" | "order" | "plain";
// first match wins: "Tarikh ambil" is pickup, "Cap masa" is the form's own timestamp
const ROLES: [Role, RegExp][] = [
  ["time", /^(timestamp|cap masa|masa)$/i],
  ["email", /e-?mel|email/i],
  ["phone", /phone|telefon|whatsapp|\bno\.? ?(hp|tel)\b|handphone/i],
  ["name", /\b(name|nama)\b/i],
  ["pickup", /pick ?-?up|ambil|collect|delivery|hantar|tarikh|\bdate\b|bila/i],
  ["order", /order|pesanan|tempahan|item|menu|produk|product|kuantiti|quantity|qty|bayar|pay/i],
];
const roleOf = (header: string): Role => ROLES.find(([, re]) => re.test(header.trim()))?.[0] ?? "plain";

// "2026/12/04 8:01:23 PM GMT+8" · "4/12/2026 20:01:23" · "2026-12-04 20:01". Day before month unless the
// second number can't be a month. Times are Malaysia (+08:00).
const STAMP = /^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?\.?m?\.?/i;

/** A form Timestamp → ISO, or null if unreadable. */
export function formStamp(v: string): string | null {
  const m = STAMP.exec(v.trim());
  if (!m) return null;
  const [, a, b, c, h, mi, sec, ap] = m;
  let [y, mo, d] = a.length === 4 ? [+a, +b, +c] : +b > 12 ? [+c, +a, +b] : [+c, +b, +a];
  if (y < 100) y += 2000;
  let hour = +h;
  if (ap) hour = (hour % 12) + (ap.toLowerCase() === "p" ? 12 : 0);
  const at = Date.UTC(y, mo - 1, d, hour, +mi, +(sec ?? 0)) - 8 * 3600_000;
  if (Number.isNaN(at) || new Date(at + 8 * 3600_000).getUTCDate() !== d || hour > 23) return null;
  return new Date(at).toISOString();
}

/** A form message plus the row's email column (email / e-mel), kept for order-tracker notices. */
export type FormMessage = NormalizedMessage & { email?: string };

/** Rows (header first) → form-channel messages, oldest row first. Sender = name, else phone.
 *  Text = order columns as written, "ambil <pickup>", then any other answers as "Question: answer". */
export function formRowsToMessages(rows: string[][], now: Date): FormMessage[] {
  const [header, ...body] = rows;
  if (!header) return [];
  const roles = header.map(roleOf);
  const out: FormMessage[] = [];
  // no readable timestamp: Malaysian midnight today + 1 ms per row, so file order survives "newest first"
  // and the same file imported again the same day has the same times (dedupe in `unseen`)
  // shortcut: re-importing a stamp-less file on another day adds it again; Google always writes a Timestamp
  const day = new Date(now.getTime() + 8 * 3600_000);
  const midnight = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) - 8 * 3600_000;
  body.forEach((row, i) => {
    const get = (r: Role) => row.flatMap((v, j) => (roles[j] === r && v.trim() ? [v.trim()] : []));
    const text = [
      ...get("order"),
      ...get("pickup").map((v) => `ambil ${v}`),
      ...row.flatMap((v, j) => (roles[j] === "plain" && v.trim() ? [`${header[j].trim()}: ${v.trim()}`] : [])),
    ].join(", ").replace(/\s*\n\s*/g, " ");
    if (!text) return;
    const sender = get("name")[0] ?? get("phone")[0];
    const time = get("time")[0];
    const email = get("email")[0];
    out.push({
      ...(sender ? { sender } : {}),
      ...(email ? { email } : {}),
      text,
      sent_at: (time && formStamp(time)) || new Date(midnight + i).toISOString(),
      channel: "form",
    });
  });
  return out;
}
