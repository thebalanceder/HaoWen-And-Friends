// POST: sign the visitor in anonymously (once) and give them private copies of both demo shops.
import { NextResponse } from "next/server";
import { adminDb, userDb } from "@/lib/db";
import { isStaleCopy } from "@/lib/demo";
import { fail, myShops } from "../own";

export async function POST() {
  const db = await userDb();
  let user = (await db.auth.getUser()).data.user;
  if (!user) {
    const { data, error } = await db.auth.signInAnonymously();
    if (error || !data.user) return fail(503, `Demo sign-in failed: ${error?.message ?? "no user"}`);
    user = data.user;
  }
  // expired copies (everyone's) go first, so a returning visitor past 24 h gets fresh shops
  await adminDb().rpc("cleanup_expired_demos");
  let shops = await myShops(db);
  // a copy cloned before today (MY) has yesterday's seed dates and an empty Tonight: reset it, like the Reset button
  if (shops.some((s) => isStaleCopy(s.expires_at, new Date()))) {
    const { error } = await db.rpc("reset_demo", { user_id: user.id });
    if (error) return fail(500, error.message);
    shops = await myShops(db);
  } else if (!shops.length) {
    const { error } = await db.rpc("clone_demo_shop", { user_id: user.id });
    if (error) return fail(500, error.message);
    shops = await myShops(db);
  }
  return NextResponse.json({ shops });
}
