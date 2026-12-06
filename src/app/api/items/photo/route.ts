// /api/items/photo (Tee, run 7): a menu item's photo. POST {shopId, item, image} adds or replaces it (image is a
// shrunk data URL) or removes it (image null). GET ?shop=<id> gives { photos: { item name: signed url } }.
// The item must already be saved: photos are keyed to the item row, so a rename in Settings drops the photo.
import { NextResponse } from "next/server";
import { z } from "zod";
import { decodeImage, findItem, LINK_SECONDS, photoStore } from "@/lib/itemPhotos";
import { serverDb } from "@/lib/serverDb";
import { fail, ownShop } from "../../demo/own";

const Body = z.object({
  shopId: z.string().uuid(),
  item: z.string().min(1).max(200),
  image: z.string().max(3_000_000).nullable(), // ~2 MB of bytes once decoded; the client sends about 100 KB
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Need shopId, item and image");
  const { shopId, item, image } = parsed.data;
  if (!(await ownShop(shopId, false))) return fail(404, "Not your shop");
  const img = image === null ? null : decodeImage(image);
  if (image !== null && !img) return fail(400, "Photo must be a JPG, PNG or WebP");

  const db = serverDb();
  const row = await findItem(db, shopId, item);
  if (!row) return fail(409, "Save the item first, then add its photo");

  const store = await photoStore();
  let path: string | null = null;
  if (img) {
    // a new name each time, so no cached copy of the old photo is ever shown
    path = `${shopId}/${row.id}-${Date.now()}.${img.ext}`;
    const up = await store.upload(path, img.bytes, { contentType: img.type });
    if (up.error) return fail(502, up.error.message);
  }
  await db.query(`update items set photo_path = $1 where id = $2`, [path, row.id]);
  if (row.photo_path) await store.remove([row.photo_path]); // after the row moved on: a failure only leaves an orphan file
  const url = path ? (await store.createSignedUrl(path, LINK_SECONDS)).data?.signedUrl ?? null : null;
  return NextResponse.json({ url });
}

export async function GET(req: Request) {
  const shopId = new URL(req.url).searchParams.get("shop");
  if (!(await ownShop(shopId, false))) return fail(404, "Not your shop");
  const rows = (await serverDb().query<{ name: string; photo_path: string }>(
    `select name, photo_path from items where shop_id = $1 and active and photo_path is not null`, [shopId])).rows;
  if (!rows.length) return NextResponse.json({ photos: {} });
  const { data } = await (await photoStore()).createSignedUrls(rows.map((r) => r.photo_path), LINK_SECONDS);
  const photos: Record<string, string> = {};
  rows.forEach((r, i) => { const u = data?.[i]?.signedUrl; if (u) photos[r.name] = u; });
  return NextResponse.json({ photos });
}
