// GET & PUT /api/setup/config — load and update a signed-in seller's ShopConfig for Settings.
import { NextResponse } from "next/server";
import { z } from "zod";
import { userDb } from "@/lib/db";
import { ShopConfig } from "@/lib/schemas";
import { serverDb } from "@/lib/serverDb";
import { loadShopConfig, saveShopConfig } from "@/lib/setup";

const PutBody = z.object({
  shopId: z.string().uuid(),
  config: ShopConfig,
});

export async function GET(req: Request) {
  const db = await userDb();
  const user = (await db.auth.getUser()).data.user;
  if (!user) {
    return NextResponse.json({ shopId: null, config: null, shops: [] });
  }

  const { data: all, error } = await db
    .from("shops")
    .select("id, name, business_type, is_demo")
    .order("is_demo", { ascending: true })
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // a seller who tried /demo owns demo copies too: their Shop page shows only real shops
  const shops = all?.some((s) => !s.is_demo) ? all.filter((s) => !s.is_demo) : all;
  if (!shops?.length) {
    return NextResponse.json({ shopId: null, config: null, shops: [] });
  }

  const requested = new URL(req.url).searchParams.get("shop");
  const chosen = shops.find((s) => s.id === requested) ?? shops[0];
  const config = await loadShopConfig(serverDb(), user.id, chosen.id);
  return NextResponse.json({ shopId: chosen.id, config, shops });
}

export async function PUT(req: Request) {
  const raw = await req.json().catch(() => null);
  const parsed = PutBody.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid shop settings" }, { status: 400 });
  }

  const db = await userDb();
  const user = (await db.auth.getUser()).data.user;
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  try {
    const saved = await saveShopConfig(serverDb(), user.id, parsed.data.config, { shopId: parsed.data.shopId });
    return NextResponse.json(saved);
  } catch (e) {
    const msg = (e as Error).message;
    const status = /not found/i.test(msg) ? 404 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
