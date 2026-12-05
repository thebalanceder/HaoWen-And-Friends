// POST a chat screenshot or a WhatsApp chat export (.txt/.zip), as a data URL → the customers' messages, through processMessage.
// Screenshot: the ILMU vision model reads the bubbles (zod-checked; invalid → needs_review). Export: parsed in plain TS.
import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { serverDb } from "@/lib/serverDb";
import { importExport, importShot } from "@/app/(app)/inbox/inbox";
import { currentShopId } from "@/app/(app)/inbox/shop";

export const maxDuration = 60; // one ILMU call per message

export type ChatImportResult =
  | { ok: true; added: number; skipped: number; failed: number; paused: number; noCredit: number }
  | { ok: false; error: "pick_seller"; senders: string[] }
  | { ok: false; error: "empty" | "bad_file" | "too_big" | "too_many_rows" | "save_failed" };

const Body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("screenshot"), file: z.string().regex(/^data:image\/(png|jpeg|webp);base64,/) }),
  z.object({ kind: z.literal("export"), file: z.string().regex(/^data:[^,]*;base64,/), me: z.string().max(100).optional() }),
]);

const reply = (body: ChatImportResult, status = 200) => NextResponse.json(body, { status });

export async function POST(req: Request) {
  const shopId = await currentShopId(); // signed out → /login
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return reply({ ok: false, error: "bad_file" }, 400);
  if (body.data.file.length > 4_100_000) return reply({ ok: false, error: "too_big" }, 413); // 3 MB file as base64; under Vercel's 4.5 MB body limit
  try {
    const now = new Date();
    const b = body.data;
    const r = b.kind === "screenshot"
      ? await importShot(serverDb(), shopId, b.file, now)
      : await importExport(serverDb(), shopId, Buffer.from(b.file.slice(b.file.indexOf(",") + 1), "base64"), b.me, now);
    if (!r) return reply({ ok: false, error: "empty" }, 400);
    if (r === "bad_file") return reply({ ok: false, error: r }, 400);
    if (r === "too_many_rows") return reply({ ok: false, error: r }, 413);
    if ("pick" in r) return reply({ ok: false, error: "pick_seller", senders: r.pick });
    revalidatePath("/inbox");
    return reply({ ok: true, added: r.ok, skipped: r.skipped, failed: r.failed, paused: r.paused, noCredit: r.noCredit });
  } catch (e) {
    unstable_rethrow(e);
    console.error("import: chat failed", e);
    return reply({ ok: false, error: "save_failed" }, 500);
  }
}
