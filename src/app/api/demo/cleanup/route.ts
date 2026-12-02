// GET: Vercel cron (vercel.json) deletes demo copies past their 24 h expiry.
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/db";
import { fail } from "../own";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return fail(401, "Unauthorized");
  const { data, error } = await adminDb().rpc("cleanup_expired_demos");
  if (error) return fail(500, error.message);
  return NextResponse.json({ deleted: data });
}
