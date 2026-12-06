// Try demo, Telegram mode: run a visitor's typed text through the real Telegram adapter, but capture the bot's
// replies instead of calling Telegram. Approve in the demo is local only, so nothing is ever sent.
import type { Db } from "../orders";
import { handleTelegramUpdate, TelegramUpdate, type TelegramDeps, type TelegramOutcome } from "./telegram";

/** A stable fake Telegram chat id per demo shop (shops are per-visitor copies, so it is per-visitor too). */
export const demoChatId = (shopId: string) => parseInt(shopId.replace(/-/g, "").slice(0, 12), 16);

export async function demoTelegram(
  shopId: string,
  text: string,
  db: Db,
  now: Date,
  deps: Omit<TelegramDeps, "send"> = {},
): Promise<{ replies: string[]; outcome: TelegramOutcome }> {
  const id = demoChatId(shopId);
  const secs = Math.floor(now.getTime() / 1000);
  const update = TelegramUpdate.parse({
    update_id: now.getTime(),
    message: { message_id: secs, chat: { id }, from: { id, first_name: "Demo" }, date: secs, text },
  });
  const replies: string[] = [];
  const outcome = await handleTelegramUpdate(shopId, update, db, {
    ...deps, send: async (_chat, reply) => replies.push(reply), sendPhoto: async (_chat, _path, caption) => replies.push(`[photo] ${caption}`),
  });
  return { replies, outcome };
}
