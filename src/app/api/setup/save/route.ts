// POST /api/setup/save — validates ShopConfig and saves the new (or updated) shop in one DB transaction.
import { NextResponse } from "next/server";
import { z } from "zod";
import { userDb } from "@/lib/db";
import { ShopConfig } from "@/lib/schemas";
import { serverDb } from "@/lib/serverDb";
import { saveShopConfig, TranscriptEntry } from "@/lib/setup";

const Body = z.object({
  draft: ShopConfig,
  transcript: z.array(TranscriptEntry).max(80).optional(),
  shopId: z.string().uuid().optional(),
});

export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please fill shop name, business type, and valid items before saving." },
      { status: 400 },
    );
  }

  const db = await userDb();
  let user = (await db.auth.getUser()).data.user;
  if (!user) {
    const { data, error } = await db.auth.signInAnonymously();
    if (error || !data.user) {
      return NextResponse.json({ error: `Sign-in failed: ${error?.message ?? "no user"}` }, { status: 503 });
    }
    user = data.user;
  }

  try {
    const saved = await saveShopConfig(serverDb(), user.id, parsed.data.draft, {
      shopId: parsed.data.shopId,
      transcript: parsed.data.transcript,
    });
    return NextResponse.json(saved);
  } catch (e) {
    const msg = (e as Error).message;
    const status = /not found/i.test(msg) ? 404 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
