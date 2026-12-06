// Menu photos (Tee, run 7): the data-URL check and /api/items/photo (ownership, save-first, replace, remove).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { decodeImage } from "@/lib/itemPhotos";

const SHOP = "a0000000-0000-4000-8000-000000000001";
const JPG = "data:image/jpeg;base64,/9j/4AAQ";

const queries: { sql: string; params?: unknown[] }[] = [];
let items: { id: string; name: string; photo_path: string | null }[] = [];
let owned = true;
const store = {
  upload: vi.fn(async () => ({ error: null })),
  remove: vi.fn(async () => ({ error: null })),
  createSignedUrl: vi.fn(async (p: string) => ({ data: { signedUrl: `https://s/${p}?token=t` } })),
  createSignedUrls: vi.fn(async (ps: string[]) => ({ data: ps.map((p) => ({ signedUrl: `https://s/${p}` })) })),
};
vi.mock("@/lib/serverDb", () => ({
  serverDb: () => ({
    query: async (sql: string, params?: unknown[]) => {
      queries.push({ sql, params });
      return { rows: /photo_path is not null/.test(sql) ? items.filter((i) => i.photo_path) : sql.startsWith("select") ? items : [] };
    },
  }),
}));
vi.mock("@/lib/itemPhotos", async (orig) => ({ ...(await orig<object>()), photoStore: async () => store }));
vi.mock("@/app/api/demo/own", async (orig) => ({
  ...(await orig<object>()),
  ownShop: async () => (owned ? { db: null, shop: { id: SHOP, name: "Kuih Kak Ani" } } : null),
}));
const { GET, POST } = await import("@/app/api/items/photo/route");

const post = (body: object) => POST(new Request("http://x/api/items/photo", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  queries.length = 0;
  owned = true;
  items = [{ id: "i1", name: "Kuih Lapis", photo_path: null }];
  Object.values(store).forEach((f) => f.mockClear());
});

describe("decodeImage", () => {
  it("takes jpeg/png/webp data URLs only", () => {
    expect(decodeImage(JPG)).toMatchObject({ type: "image/jpeg", ext: "jpg" });
    expect(decodeImage("data:image/png;base64,iVBO")?.ext).toBe("png");
    expect(decodeImage("data:image/svg+xml;base64,PHN2")).toBeNull();
    expect(decodeImage("https://evil/x.jpg")).toBeNull();
  });
});

describe("/api/items/photo", () => {
  it("refuses a shop that is not the seller's, and a non-image", async () => {
    owned = false;
    expect((await post({ shopId: SHOP, item: "Kuih lapis", image: JPG })).status).toBe(404);
    owned = true;
    expect((await post({ shopId: SHOP, item: "Kuih lapis", image: "data:text/html;base64,PGI+" })).status).toBe(400);
    expect(store.upload).not.toHaveBeenCalled();
  });

  it("an unsaved item gets 409", async () => {
    expect((await post({ shopId: SHOP, item: "Seri muka", image: JPG })).status).toBe(409);
  });

  it("adds a photo to the saved item (name matched like Save), and replacing removes the old file", async () => {
    const r = await post({ shopId: SHOP, item: "  kuih   lapis ", image: JPG });
    expect(r.status).toBe(200);
    const path = (store.upload.mock.calls[0] as unknown[])[0] as string;
    expect(path).toMatch(new RegExp(`^${SHOP}/i1-[0-9]+[.]jpg$`));
    expect(await r.json()).toEqual({ url: `https://s/${path}?token=t` });
    expect(queries.at(-1)).toMatchObject({ params: [path, "i1"] });
    expect(store.remove).not.toHaveBeenCalled();

    items[0].photo_path = path;
    await post({ shopId: SHOP, item: "Kuih Lapis", image: JPG });
    expect(store.remove).toHaveBeenCalledWith([path]);
  });

  it("image null removes the photo", async () => {
    items[0].photo_path = `${SHOP}/i1-1.jpg`;
    expect(await (await post({ shopId: SHOP, item: "Kuih Lapis", image: null })).json()).toEqual({ url: null });
    expect(queries.at(-1)).toMatchObject({ params: [null, "i1"] });
    expect(store.remove).toHaveBeenCalledWith([`${SHOP}/i1-1.jpg`]);
    expect(store.upload).not.toHaveBeenCalled();
  });

  it("GET lists item name → signed link", async () => {
    items.push({ id: "i2", name: "Karipap", photo_path: `${SHOP}/i2-1.jpg` });
    const r = await GET(new Request(`http://x/api/items/photo?shop=${SHOP}`));
    expect(await r.json()).toEqual({ photos: { Karipap: `https://s/${SHOP}/i2-1.jpg` } });
  });
});
