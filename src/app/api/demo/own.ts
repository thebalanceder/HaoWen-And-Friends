// Shared by the demo routes: the signed-in visitor's client, and a guard that a shop is one of their demo copies.
import { NextResponse } from "next/server";
import { userDb } from "@/lib/db";

export const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

/** The visitor's own demo shop (RLS hides everyone else's), or null. A seller's real shop is refused, so the
 *  demo routes never write into it. serverDb bypasses RLS, so call this first. */
export async function ownShop(shopId: unknown, demoOnly = true) {
  if (typeof shopId !== "string" || !/^[0-9a-f-]{36}$/i.test(shopId)) return null;
  const db = await userDb();
  const q = db.from("shops").select("id, name, business_type").eq("id", shopId);
  // the app's own routes (slips, orders, simulator) pass false: the seller's real shop, still RLS-scoped to them
  const { data } = await (demoOnly ? q.eq("is_demo", true) : q).maybeSingle();
  return data ? { db, shop: data as { id: string; name: string; business_type: string } } : null;
}

/** The visitor's demo shops (never their real one), oldest name first. */
export async function myShops(db: Awaited<ReturnType<typeof userDb>>) {
  const { data, error } = await db.from("shops").select("id, name, business_type, expires_at").eq("is_demo", true).order("name");
  if (error) throw new Error(error.message);
  return data;
}
