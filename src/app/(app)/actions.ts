"use server";
// #148: the shell's Buka / Penuh / Tutup toggle, saved to shops.status. The engine reads it before making an order.
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { userDb } from "@/lib/db";
import { setShopStatus } from "@/lib/orders";
import { ShopStatus } from "@/lib/schemas";
import { serverDb } from "@/lib/serverDb";
import { currentShopId } from "./inbox/shop";

/** Save the shop status. Only the shop's owner can change it; false → the toggle goes back to what it was. */
export async function setShopStatusAction(input: string): Promise<boolean> {
  const status = ShopStatus.safeParse(input);
  if (!status.success) return false;
  try {
    const shopId = await currentShopId();
    const { data: { user } } = await (await userDb()).auth.getUser();
    const db = serverDb();
    // no user only happens with DEV_SHOP_ID (local dev, never production): act as that shop's owner
    const owner = user?.id ?? (await db.query<{ owner_user_id: string }>(
      `select owner_user_id from shops where id = $1`, [shopId])).rows[0]?.owner_user_id;
    if (!owner) return false;
    const ok = await setShopStatus(db, owner, shopId, status.data);
    if (ok) revalidatePath("/", "layout");
    return ok;
  } catch (e) {
    unstable_rethrow(e); // signed out: let the redirect to /login through
    console.error("shell: saving the shop status failed", e);
    return false;
  }
}
