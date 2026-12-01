# Slice B3 — Message inputs + payments (OpenCode)

You own every way a message gets in, turning each source into `NormalizedMessage[]` for B1's `processMessage`, plus payment slips. Mostly pure functions with heavy tests: perfect for test-first work.

Full spec: [../spec/SPEC.md](../spec/SPEC.md). Rules: [../../AGENTS.md](../../AGENTS.md).

## Files you own
`src/lib/channels/**` (`paste.ts`, `exportParser.ts`, `screenshot.ts`, `telegram.ts`), `src/lib/payments.ts`, `src/app/api/{import,screenshot,slips,telegram}/**`, `tests/channels/**`, `tests/fixtures/{exports,screenshots,slips}/**`, `docs/build-log/B3.md`.

## Tickets (in order)

- **P11 Chat export parser (start today, needs only P00 types).** **Taken by B1 (#14).** Android and iPhone `.txt` formats (both date styles, multi-line messages, media placeholders). Incremental by `chat_imports.last_message_at`.
  Done-check: parser tests pass on both formats; re-import adds 0; longer file adds only new ones.
- **P06a Paste splitter.** **Taken by B1 (#15).** `splitPaste(text)` → lines with sender if present (`[1/12, 9:01 pm] Aina: ...`), else no sender (UI asks "From who?").
  Done-check: tests for WhatsApp-copied blocks, plain lines, and mixed.
- **P10 Screenshot import.** **Taken by B1 (#16).** Flash reads only left-side bubbles + timestamps (right side = context). Unclear bubbles → needs a look. Uses B1's `callJson`.
  Done-check: 3 realistic screenshots give the expected messages; no seller reply becomes an order.
- **P14 Payment slips.** Read slip, match order, flag `mismatch` (wrong amount) or `duplicate` (image hash). Results only `matched | mismatch | duplicate | unmatched`; never "fake".
  Done-check: seeded right, wrong and duplicate slips → matched, mismatch, duplicate.
- **P20 Telegram (bonus, last).** Webhook with secret header, name on `/start`, approved replies sent via bot.
  Done-check: order from a real phone appears in Inbox; approved reply arrives.

## You serve others
B2's paste box calls `splitPaste`; B4's simulator calls the same entry point the import route uses. Publish function signatures on the board as soon as they are stable.
