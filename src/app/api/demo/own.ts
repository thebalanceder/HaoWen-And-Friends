// Shared by the demo routes: the signed-in visitor's client, and a guard that a shop is theirs.
import { NextResponse } from "next/server";
import { userDb } from "@/lib/db";

export const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

/** The visitor's own shop (RLS hides everyone else's), or null. serverDb bypasses RLS, so call this first. */
export async function ownShop(shopId: unknown) {
  if (typeof shopId !== "string" || !/^[0-9a-f-]{36}$/i.test(shopId)) return null;
  const db = await userDb();
  const { data } = await db.from("shops").select("id, name").eq("id", shopId).maybeSingle();
  return data ? { db, shop: data as { id: string; name: string } } : null;
}

/** The visitor's demo shops, oldest name first. */
export async function myShops(db: Awaited<ReturnType<typeof userDb>>) {
  const { data, error } = await db.from("shops").select("id, name, business_type, expires_at").order("name");
  if (error) throw new Error(error.message);
  return data;
}
