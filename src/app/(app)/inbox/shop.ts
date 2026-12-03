// P13: the seller app's shop is the signed-in user's own shop. Every page and action calls this, so this is
// where the login check lives (Next's advice: check next to the data, not in the layout).
import { redirect } from "next/navigation";
import { cache } from "react";
import { pickShop, type OwnShop } from "@/app/login/session";
import { userDb } from "@/lib/db";

/** The signed-in user's shop. Signed out → /login; signed in with no shop yet → /setup.
 *  Local dev only: DEV_SHOP_ID (in .env.development.local) points at a throwaway clone and skips login. */
export const currentShopId = cache(async (): Promise<string> => {
  if (process.env.NODE_ENV !== "production" && process.env.DEV_SHOP_ID) return process.env.DEV_SHOP_ID;

  const db = await userDb();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/login");

  // RLS: a user sees only the shops they own
  const { data, error } = await db.from("shops").select("id, is_demo, created_at");
  if (error) throw new Error(`shop lookup failed: ${error.message}`);
  const id = pickShop((data ?? []) as OwnShop[]);
  if (!id) redirect("/setup");
  return id;
});
