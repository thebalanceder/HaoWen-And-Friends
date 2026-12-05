// P11: WhatsApp chat export (.txt) parser. Pure, no LLM. Handles Android and iPhone formats.
import { inflateRawSync } from "node:zlib";
import type { NormalizedMessage } from "./schemas";

/** The chat .txt inside a WhatsApp export .zip (iPhone: _chat.txt), via the zip's central directory. Null: no .txt or a broken zip. */
export function chatFromZip(zip: Buffer): string | null {
  try {
    const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (end < 0) return null;
    let p = zip.readUInt32LE(end + 16);
    for (let i = zip.readUInt16LE(end + 10); i > 0 && zip.readUInt32LE(p) === 0x02014b50; i--) {
      const method = zip.readUInt16LE(p + 10), size = zip.readUInt32LE(p + 20), nameLen = zip.readUInt16LE(p + 28);
      const name = zip.toString("utf8", p + 46, p + 46 + nameLen);
      if (/\.txt$/i.test(name) && !name.startsWith("__MACOSX")) {
        const local = zip.readUInt32LE(p + 42);
        const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
        const data = zip.subarray(start, start + size);
        if (method === 0) return data.toString("utf8");
        if (method !== 8) return null;
        return inflateRawSync(data, { maxOutputLength: 20_000_000 }).toString("utf8"); // a zip bomb stops here
      }
      p += 46 + nameLen + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32);
    }
    return null;
  } catch {
    return null; // truncated or not a zip
  }
}

// Android: "1/12/26, 9:01 pm - Aina: hi"   iPhone: "[1/12/26, 9:01:05 PM] Aina: hi"
const HEAD =
  /^\[?(\d{1,2})[./-](\d{1,2})[./-](\d{2,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*(?:([ap])\.?\s?m\.?)?\]?\s*(?:-\s*)?(.*)$/i;

type Head = { a: number; b: number; y: number; h: number; min: number; s: number; ampm?: string; rest: string };

/**
 * Parse an export into messages strictly newer than `since` (chat_imports.last_message_at).
 * Times in the file are local; Malaysia is +08:00. System lines (no sender) are dropped;
 * media placeholders ("<Media omitted>", "image omitted") are kept as text so the seller still sees them.
 * The caller picks which sender is the seller and filters those out.
 */
export function parseChatExport(file: string, since?: string | null): NormalizedMessage[] {
  const parsed: (Head | string)[] = file.split(/\r?\n/).map((raw) => {
    const line = raw
      .replace(/[‎‏‪-‮﻿]/g, "") // iPhone LRM and other direction marks
      .replace(/[  ]/g, " "); // iOS puts a narrow no-break space before AM/PM
    const m = HEAD.exec(line);
    if (!m) return line;
    // iPhone marks system notices with an LRM after "Name: " (same mark as media, which we keep)
    const system = /:\s‎/.test(raw) && !/omitted|<attached:/i.test(raw);
    const rest = system ? "" : m[8];
    return { a: +m[1], b: +m[2], y: +m[3], h: +m[4], min: +m[5], s: m[6] ? +m[6] : 0, ampm: m[7]?.toLowerCase(), rest };
  });

  // Malaysian phones write day/month; switch only if the file proves month/day (second field > 12).
  const heads = parsed.filter((p): p is Head => typeof p !== "string");
  const monthFirst = heads.some((p) => p.b > 12) && !heads.some((p) => p.a > 12);

  const out: { sender?: string; text: string; sent_at: string }[] = [];
  let current: (typeof out)[number] | null = null;
  for (const p of parsed) {
    if (typeof p === "string") {
      if (current) current.text += "\n" + p; // continuation of a multi-line message
      continue;
    }
    const colon = p.rest.indexOf(": ");
    if (colon < 0) {
      current = null; // system line ("Messages and calls are end-to-end encrypted", "Aina joined")
      continue;
    }
    const [day, month] = monthFirst ? [p.b, p.a] : [p.a, p.b];
    let h = p.h % (p.ampm ? 12 : 24);
    if (p.ampm === "p") h += 12;
    const year = p.y < 100 ? 2000 + p.y : p.y;
    const pad = (n: number) => String(n).padStart(2, "0");
    current = {
      sender: p.rest.slice(0, colon).trim(),
      text: p.rest.slice(colon + 2),
      sent_at: `${year}-${pad(month)}-${pad(day)}T${pad(h)}:${pad(p.min)}:${pad(p.s)}+08:00`,
    };
    out.push(current);
  }

  const after = since ? Date.parse(since) : -Infinity;
  return out
    .map((m) => ({ ...m, text: m.text.trim() }))
    .filter((m) => m.text && Date.parse(m.sent_at) > after)
    .map((m) => ({ sender: m.sender, text: m.text, sent_at: m.sent_at, channel: "export" as const }));
}
