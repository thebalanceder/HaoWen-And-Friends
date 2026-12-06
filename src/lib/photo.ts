// Shrink a phone photo in the browser before it is posted as a data URL: Vercel refuses request bodies over 4.5 MB,
// and base64 adds a third, so a 4 MB price-list photo would fail. 1600 px on the long side is still readable for ILMU.
export const MAX_SIDE = 1600;

/** Width and height scaled down to fit `max` on the long side; never scaled up. */
export function fitWithin(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

/** JPEG data URL of `file` at most `max` px wide/high. Throws when the browser can't decode it (e.g. HEIC). */
export async function shrinkPhoto(file: Blob, max = MAX_SIDE): Promise<string> {
  const img = await createImageBitmap(file);
  const { w, h } = fitWithin(img.width, img.height, max);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
  img.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}
