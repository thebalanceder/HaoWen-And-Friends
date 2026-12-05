// POST {shopId, csv}: a Google Form CSV run through processMessage into the visitor's demo shop. Same reply as /api/demo/paste.
import { NextResponse } from "next/server";
import { formRowsToMessages, MAX_CSV_ROWS, parseCsv } from "@/lib/formCsv";
import { processMessage } from "@/lib/process";
import { serverDb } from "@/lib/serverDb";
import { saveFormEmails } from "@/lib/tracker";
import { fail, ownShop } from "../own";

export const maxDuration = 60; // one ILMU call per row, run side by side

export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const shopId = typeof raw?.shopId === "string" ? raw.shopId.trim() : "";
  const csv = typeof raw?.csv === "string" ? raw.csv : "";
  if (!shopId) return fail(400, "Choose a demo shop first");
  if (csv.length > 100_000) return fail(413, "CSV too big for the demo");
  const own = await ownShop(shopId);
  if (!own) return fail(404, "Not your demo shop");
  const now = new Date();
  const rows = formRowsToMessages(parseCsv(csv), now);
  if (rows.length === 0) return fail(400, "No order rows in this CSV");
  if (rows.length > MAX_CSV_ROWS) return fail(413, `Too many rows (max ${MAX_CSV_ROWS})`);
  // shortcut: like the paste demo, the form's Timestamps are replaced by "just now" so "esok" lands on Tonight
  const recent = rows.slice(0, 20).map((m, i, all) => ({ ...m, sent_at: new Date(now.getTime() - (all.length - i) * 60_000).toISOString() }));
  try {
    const results = await Promise.all(recent.map((m) => processMessage(own.shop.id, m, serverDb())));
    await saveFormEmails(serverDb(), own.shop.id, recent);
    return NextResponse.json({ results });
  } catch (e) {
    console.error("demo: csv failed", e);
    return fail(500, "Could not read the CSV rows. Try again.");
  }
}
