// POST: throw away the visitor's demo shops and clone the seed again.
import { NextResponse } from "next/server";
import { userDb } from "@/lib/db";
import { fail, myShops } from "../own";

export async function POST() {
  const db = await userDb();
  const user = (await db.auth.getUser()).data.user;
  if (!user) return fail(401, "Start the demo first");
  const { error } = await db.rpc("reset_demo", { user_id: user.id });
  if (error) return fail(500, error.message);
  return NextResponse.json({ shops: await myShops(db) });
}
