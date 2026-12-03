// Server-only ILMU client (plain TS, no parameter properties: scripts/smoke.ts runs it via node type-stripping). Never import from a client component: the key lives in process.env.
import OpenAI, { APIConnectionTimeoutError, APIError } from "openai";
import { z } from "zod";

if (typeof window !== "undefined") throw new Error("src/lib/ilmu.ts is server-only");

export const MODELS = { text: "ilmu-mini-v3.3", image: "ilmu-glm-5.3-flash" } as const;
// shortcut: hand-entered ILMU price, update if ILMU publishes per-token rates
export const RM_PER_1K_TOKENS: Record<string, number> = { [MODELS.text]: 0.002, [MODELS.image]: 0.004 };

/** One ILMU call, for cost + latency logging (ai_calls). */
export type AiCall = { model: string; prompt_tokens: number; completion_tokens: number; ms: number; outcome: "ok" | "paused" | "invalid" };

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

/** One ILMU call -> zod-validated JSON. images are URLs or data URLs; any image switches to the image model.
 *  onCall gets tokens + time once the call ends ok, paused or invalid (other errors are rethrown unlogged). */
export async function callJson<S extends z.ZodType>(prompt: string, schema: S, images: string[] = [], onCall?: (m: AiCall) => void): Promise<z.infer<S>> {
  const apiKey = process.env.ILMU_API_KEY;
  if (!apiKey) throw new Error("ILMU_API_KEY is not set (put it in .env.local)");
  const client = new OpenAI({ apiKey, baseURL: "https://api.ilmu.ai/v1", timeout: 30_000, maxRetries: 1 });

  const model = images.length ? MODELS.image : MODELS.text;
  const t0 = Date.now();
  let usage: { prompt_tokens?: number; completion_tokens?: number } | undefined;
  const done = (outcome: AiCall["outcome"]) => onCall?.({
    model, prompt_tokens: usage?.prompt_tokens ?? 0, completion_tokens: usage?.completion_tokens ?? 0, ms: Date.now() - t0, outcome });

  let raw: string;
  try {
    const res = await client.chat.completions.create({
      model,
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
    usage = res.usage ?? undefined;
  } catch (e) {
    const reason = e instanceof APIConnectionTimeoutError ? "timeout"
      : e instanceof APIError && e.status === 429 ? "rate_limit"
      : e instanceof APIError && e.status === 402 ? "no_credit" : null;
    if (!reason) throw e;
    done("paused");
    throw new AiPaused(reason, { cause: e });
  }

  let out: z.infer<S>;
  try {
    // models sometimes wrap JSON in a ```json fence
    // ...and sometimes write "null" as a string for an empty field; zod still checks everything else
    out = schema.parse(JSON.parse(raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ""), (_, v) => (v === "null" ? null : v)));
  } catch (e) {
    done("invalid");
    throw new AiInvalid(raw, { cause: e });
  }
  done("ok");
  return out;
}
