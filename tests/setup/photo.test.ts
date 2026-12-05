import { describe, expect, it } from "vitest";
import { fitWithin, MAX_SIDE } from "@/lib/photo";

describe("fitWithin", () => {
  it("scales a big phone photo down to MAX_SIDE on the long side, keeping the shape", () => {
    expect(fitWithin(4000, 3000)).toEqual({ w: MAX_SIDE, h: 1200 });
    expect(fitWithin(3024, 4032)).toEqual({ w: 1200, h: MAX_SIDE });
  });
  it("never scales a small photo up", () => {
    expect(fitWithin(800, 600)).toEqual({ w: 800, h: 600 });
  });
  // base64 of a MAX_SIDE x MAX_SIDE JPEG is far under Vercel's 4.5 MB body limit even at 4 bytes/px raw
  it("keeps the worst case pixel count bounded", () => {
    const { w, h } = fitWithin(10000, 10000);
    expect(w * h).toBe(MAX_SIDE * MAX_SIDE);
  });
});
