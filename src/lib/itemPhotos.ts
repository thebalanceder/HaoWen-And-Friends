// Menu photos (Tee, run 7): files live in the private bucket "item-photos"; only the service role touches it.
import type { Db } from "./orders";

export const PHOTO_BUCKET = "item-photos";
/** Signed links last an hour: long enough for Telegram to fetch them and for a Settings visit. */
export const LINK_SECONDS = 3600;

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** The shop's active item called `name` (matched the way Settings saves items), or null. */
export async function findItem(db: Db, shopId: string, name: string) {
  const rows = (await db.query<{ id: string; name: string; photo_path: string | null }>(
    `select id, name, photo_path from items where shop_id = $1 and active`, [shopId])).rows;
  return rows.find((r) => norm(r.name) === norm(name)) ?? null;
}

/** "data:image/jpeg;base64,…" → bytes and type; null for anything that is not a jpeg/png/webp data URL. */
export function decodeImage(dataUrl: string): { type: string; ext: string; bytes: Buffer } | null {
  const m = dataUrl.match(/^data:(image\/(jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  return { type: m[1], ext: m[2] === "jpeg" ? "jpg" : m[2], bytes: Buffer.from(m[3], "base64") };
}

/** Service-role Storage for the photo bucket. Imported lazily so tests and the bot never load next/headers. */
export async function photoStore() {
  const { adminDb } = await import("./db");
  return adminDb().storage.from(PHOTO_BUCKET);
}
