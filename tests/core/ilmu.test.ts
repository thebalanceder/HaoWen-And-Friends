import { APIConnectionTimeoutError, APIError } from "openai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const create = vi.fn();
vi.mock("openai", async (orig) => ({
  ...(await orig<typeof import("openai")>()),
  default: class {
    chat = { completions: { create } };
  },
}));

const { AiInvalid, AiPaused, MODELS, callJson } = await import("@/lib/ilmu");

const Schema = z.object({ label: z.string(), qty: z.number() });
const reply = (content: string) => ({ choices: [{ message: { content } }] });

beforeEach(() => {
  create.mockReset();
  process.env.ILMU_API_KEY = "test-key";
});

describe("callJson", () => {
  it("returns zod-validated JSON (also when wrapped in a ```json fence)", async () => {
    create.mockResolvedValueOnce(reply('```json\n{"label":"order","qty":2}\n```'));
    await expect(callJson("hi", Schema)).resolves.toEqual({ label: "order", qty: 2 });
    expect(create.mock.calls[0][0].model).toBe(MODELS.text);
  });

  it('reads a "null" string as null (eval M07/M10: "payment_method":"null")', async () => {
    const S = z.object({ label: z.string(), pay: z.enum(["cod"]).nullable() });
    create.mockResolvedValueOnce(reply('{"label":"change","pay":"null"}'));
    await expect(callJson("hi", S)).resolves.toEqual({ label: "change", pay: null });
  });

  it("uses the image model and sends images as image_url parts", async () => {
    create.mockResolvedValueOnce(reply('{"label":"payment","qty":1}'));
    await callJson("slip", Schema, ["data:image/png;base64,AAA"]);
    const req = create.mock.calls[0][0];
    expect(req.model).toBe(MODELS.image);
    expect(req.messages.at(-1).content).toContainEqual({
      type: "image_url",
      image_url: { url: "data:image/png;base64,AAA" },
    });
  });

  it.each([
    ["not json", "hello"],
    ["wrong shape", '{"label":"order"}'],
    ["empty", ""],
  ])("throws AiInvalid on %s", async (_, content) => {
    create.mockResolvedValueOnce(reply(content));
    const err = await callJson("hi", Schema).catch((e) => e);
    expect(err).toBeInstanceOf(AiInvalid);
    expect(err.raw).toBe(content);
  });

  it.each([
    [429, "rate_limit"],
    [402, "no_credit"],
  ] as const)("maps HTTP %i to AiPaused(%s)", async (status, reason) => {
    create.mockRejectedValueOnce(new APIError(status, {}, "x", new Headers()));
    const err = await callJson("hi", Schema).catch((e) => e);
    expect(err).toBeInstanceOf(AiPaused);
    expect(err.reason).toBe(reason);
  });

  it("maps timeout to AiPaused(timeout)", async () => {
    create.mockRejectedValueOnce(new APIConnectionTimeoutError());
    const err = await callJson("hi", Schema).catch((e) => e);
    expect(err).toBeInstanceOf(AiPaused);
    expect(err.reason).toBe("timeout");
  });

  it("rethrows other errors unchanged", async () => {
    const boom = new APIError(500, {}, "boom", new Headers());
    create.mockRejectedValueOnce(boom);
    await expect(callJson("hi", Schema)).rejects.toBe(boom);
  });

  it("refuses to run without ILMU_API_KEY", async () => {
    delete process.env.ILMU_API_KEY;
    await expect(callJson("hi", Schema)).rejects.toThrow(/ILMU_API_KEY/);
    expect(create).not.toHaveBeenCalled();
  });
});
