// P30: cost + latency per ILMU call. One ai_calls row per call; aiStats sums a day for the Stats tab (#102).
import type { z } from "zod";
import { callJson, MODELS, RM_PER_1K_TOKENS, type AiCall } from "./ilmu";
import type { Query } from "./orders";

/** callJson, then one ai_calls row. A logging failure is swallowed: it must never lose the message. */
export async function loggedCall<S extends z.ZodType>(
  q: Query, shopId: string, messageId: string | null, prompt: string, schema: S, images: string[] = [],
): Promise<z.infer<S>> {
  let call: AiCall | undefined;
  try {
    return await callJson(prompt, schema, images, (c) => { call = c; });
  } finally {
    if (call) {
      try {
        await q.query(
          `insert into ai_calls (shop_id, message_id, model, prompt_tokens, completion_tokens, ms, outcome) values ($1, $2, $3, $4, $5, $6, $7)`,
          [shopId, messageId, call.model, call.prompt_tokens, call.completion_tokens, call.ms, call.outcome]);
      } catch { /* logging only */ }
    }
  }
}

export type AiStats = { messages: number; avg_s: number; rm_per_message: number; paused: number };

/** One Malaysia day (YYYY-MM-DD) of AI calls for a shop. Simulator messages never count. */
export async function aiStats(q: Query, shopId: string, day: string): Promise<AiStats> {
  const { rows } = await q.query<{ model: string; messages: number; calls: number; ms: number; tokens: number; paused: number }>(`
    select a.model, count(distinct a.message_id)::int as messages, count(*)::int as calls, sum(a.ms)::float8 as ms,
           sum(a.prompt_tokens + a.completion_tokens)::float8 as tokens, count(*) filter (where a.outcome = 'paused')::int as paused
    from ai_calls a left join messages m on m.id = a.message_id
    where a.shop_id = $1 and (m.channel is null or m.channel <> 'simulator')
      and (a.created_at at time zone 'Asia/Kuala_Lumpur')::date = $2::date
    group by a.model`, [shopId, day]);
  const sum = (k: "messages" | "calls" | "ms" | "tokens" | "paused") => rows.reduce((n, r) => n + Number(r[k]), 0);
  const rm = rows.reduce((n, r) => n + (Number(r.tokens) / 1000) * (RM_PER_1K_TOKENS[r.model] ?? RM_PER_1K_TOKENS[MODELS.text]), 0);
  const messages = sum("messages");
  return {
    messages,
    avg_s: sum("calls") ? sum("ms") / sum("calls") / 1000 : 0,
    rm_per_message: messages ? rm / messages : 0,
    paused: sum("paused"),
  };
}
