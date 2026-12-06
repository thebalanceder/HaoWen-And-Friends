// BotFather tokens look like 123456789:AA...; sellers often paste BotFather's whole reply, so pull the token out.
// Only this exact shape is ever returned, which also keeps anything else out of the Telegram API URL.
const TOKEN = /(?<![\w:-])\d{5,15}:[\w-]{30,60}(?![\w:-])/g;

/** The one bot token in `text`, or null when there is none or more than one. */
export function findBotToken(text: string): string | null {
  const found = text.match(TOKEN) ?? [];
  return found.length === 1 ? found[0] : null;
}
