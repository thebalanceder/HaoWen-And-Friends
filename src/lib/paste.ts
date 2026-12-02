// P06a: split text a seller pasted from WhatsApp into one entry per message. Pure, no LLM.

export type PastedMessage = {
  sender?: string; // missing → UI asks "From who?"
  text: string;
  stamp?: string; // raw WhatsApp time, e.g. "1/12, 9:01 pm"; day/month order and year are the caller's call
};

// iOS: "[1/12, 9:01 pm] Aina: hi" or "[1/12/26, 9:01:05 PM] Aina: hi"; Android: "1/12/26, 9:01 pm - Aina: hi".
// Deliberately separate from chatExport's HEAD: pasted stamps may lack a year and we keep the raw stamp.
const PREFIX =
  /^(?:\[(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?,? \d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]\.?m\.?)?)\]|(\d{1,2}\/\d{1,2}\/\d{2,4},? \d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]\.?m\.?)?) -) ([^:]+?): (.*)$/i;

// WhatsApp sprinkles direction marks and uses narrow no-break spaces before am/pm.
const clean = (line: string) => line.replace(/[‎‏‪-‮]/g, "").replace(/[  ]/g, " ").trim();

export function splitPaste(text: string): PastedMessage[] {
  const out: PastedMessage[] = [];
  let last: PastedMessage | undefined; // only a prefixed message takes continuation lines
  for (const raw of text.split(/\r?\n/)) {
    const line = clean(raw);
    if (!line) continue;
    const m = PREFIX.exec(line);
    if (m) {
      last = { sender: m[3].trim(), text: m[4], stamp: m[1] ?? m[2] };
      out.push(last);
    } else if (last) {
      last.text += "\n" + line;
    } else {
      out.push({ text: line });
    }
  }
  return out;
}
