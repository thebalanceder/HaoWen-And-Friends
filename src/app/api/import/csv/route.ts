// POST {csv}: the seller's Google Form responses (CSV text) → one message per row, through processMessage.
// Rows already imported are skipped, so uploading the same file twice adds nothing.
import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { serverDb } from "@/lib/serverDb";
import { importCsv } from "@/app/(app)/inbox/inbox";
import { currentShopId } from "@/app/(app)/inbox/shop";

export const maxDuration = 60; // one ILMU call per row

export type CsvImportResult =
  | { ok: true; added: number; skipped: number; failed: number; paused: number; noCredit: number }
  | { ok: false; error: "empty" | "too_big" | "too_many_rows" | "save_failed" };

const reply = (body: CsvImportResult, status = 200) => NextResponse.json(body, { status });

export async function POST(req: Request) {
  const shopId = await currentShopId(); // signed out → /login
  const raw = await req.json().catch(() => null);
  const csv = typeof raw?.csv === "string" ? raw.csv : "";
  if (csv.length > 1_000_000) return reply({ ok: false, error: "too_big" }, 413);
  try {
    const r = await importCsv(serverDb(), shopId, csv, new Date());
    if (!r) return reply({ ok: false, error: "empty" }, 400);
    if (r === "too_many_rows") return reply({ ok: false, error: r }, 413);
    revalidatePath("/inbox");
    return reply({ ok: true, added: r.ok, skipped: r.skipped, failed: r.failed, paused: r.paused, noCredit: r.noCredit });
  } catch (e) {
    unstable_rethrow(e);
    console.error("import: csv failed", e);
    return reply({ ok: false, error: "save_failed" }, 500);
  }
}
