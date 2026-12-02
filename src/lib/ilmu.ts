// Server-only ILMU client (plain TS, no parameter properties: scripts/smoke.ts runs it via node type-stripping). Never import from a client component: the key lives in process.env.
import OpenAI, { APIConnectionTimeoutError, APIError } from "openai";
import { z } from "zod";

if (typeof window !== "undefined") throw new Error("src/lib/ilmu.ts is server-only");

export const MODELS = { text: "ilmu-mini-v3.3", image: "ilmu-glm-5.3-flash" } as const;

/** ILMU is unavailable for now (rate limit, out of credit, timeout): caller marks the message ai_paused. */
export class AiPaused extends Error {
  readonly reason: "rate_limit" | "no_credit" | "timeout";
  constructor(reason: AiPaused["reason"], options?: { cause: unknown }) {
    super(`ILMU paused: ${reason}`, options);
    this.reason = reason;
    this.name = "AiPaused";
  }
}

/** ILMU answered but not with JSON matching the schema: caller routes the message to needs_review. */
export class AiInvalid extends Error {
  readonly raw: string;
  constructor(raw: string, options?: { cause: unknown }) {
    super("ILMU returned invalid JSON", options);
    this.raw = raw;
    this.name = "AiInvalid";
  }
}

/** One ILMU call -> zod-validated JSON. images are URLs or data URLs; any image switches to the image model. */
export async function callJson<S extends z.ZodType>(prompt: string, schema: S, images: string[] = []): Promise<z.infer<S>> {
  const apiKey = process.env.ILMU_API_KEY;
  if (!apiKey) throw new Error("ILMU_API_KEY is not set (put it in .env.local)");
  const client = new OpenAI({ apiKey, baseURL: "https://api.ilmu.ai/v1", timeout: 30_000, maxRetries: 1 });

  let raw: string;
  try {
    const res = await client.chat.completions.create({
      model: images.length ? MODELS.image : MODELS.text,
      temperature: 0,
      messages: [
        {
          role: "system",
          content: `Reply with only one JSON object matching this JSON Schema, no prose:\n${JSON.stringify(z.toJSONSchema(schema))}`,
        },
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            ...images.map((url) => ({ type: "image_url" as const, image_url: { url } })),
          ],
        },
      ],
    });
    raw = res.choices[0]?.message?.content ?? "";
  } catch (e) {
    if (e instanceof APIConnectionTimeoutError) throw new AiPaused("timeout", { cause: e });
    if (e instanceof APIError && e.status === 429) throw new AiPaused("rate_limit", { cause: e });
    if (e instanceof APIError && e.status === 402) throw new AiPaused("no_credit", { cause: e });
    throw e;
  }

  try {
    // models sometimes wrap JSON in a ```json fence
    // ...and sometimes write "null" as a string for an empty field; zod still checks everything else
    return schema.parse(JSON.parse(raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ""), (_, v) => (v === "null" ? null : v)));
  } catch (e) {
    throw new AiInvalid(raw, { cause: e });
  }
}
