# Slice B2 — Seller app UI (Claude Code)

You own what the seller sees every night: Tonight, Inbox, Orders, replies, login and language. You also own the design system (Monolith look) that B4 reuses.

Full spec: [../spec/SPEC.md](../spec/SPEC.md). Design: [../spec/03-Design-Brief.md](../spec/03-Design-Brief.md). Rules: [../../AGENTS.md](../../AGENTS.md).

## Files you own
`src/app/(app)/layout.tsx`, `src/app/(app)/{tonight,inbox,orders}/**`, `src/app/login/**`, `src/components/**` (shared UI kit), `src/app/globals.css`, `tailwind.config.*` (after P00), `src/lib/{strings,replies,unanswered,summary,reminders}.ts`, `src/app/api/replies/**`, `tests/ui/**`, `docs/build-log/B2.md`.

## Tickets (in order)

- **U0 Design tokens + UI kit (start today on mock data).** Monolith tokens, buttons, cards, tabs bar (Tonight · Inbox · Orders · Shop), status chips (icon + word, never colour only), 375 px first. `src/lib/strings.ts` with BM default + English.
  Done-check: a `/kit` page shows every component at 375 px with no horizontal scroll.
- **P06 Inbox.** Paste box (uses B3's `splitPaste()`; mock it until merged) with "From who?" autocomplete/add-new. Messages per customer, newest first, channel + label, one-tap relabel. Realtime.
  Done-check: pasting 5 seed lines shows 5 labelled messages < 5 s; relabel persists after reload.
- **P07 Tonight + Orders.** Three blocks: To approve, Needs a look (one-tap candidate choices), Plan + profit (renders B1's `dayPlan`). Order cards with before/after and one-tap fix.
  Done-check: seed plan + profit on screen match B1's tested numbers; an ambiguous change resolves with one tap.
- **P08 Draft replies + Approve.** Approve / Edit / Discard. Prices and dates filled from DB. Approve = copy + `wa.me/<phone>?text=`. Nothing auto-sent.
  Done-check: price edited in Settings shows in the draft; approve marks sent, discard marks discarded.
- **P13 Login + language.** Email magic link; toggle switches every label.
  Done-check: magic link works on live URL; no horizontal scroll at 375 px.
- **Extras:** P15 unanswered catcher, P16 payment reminder, P17 daily summary.

## You serve others
B4 builds demo/setup/shop screens with your `src/components/**`; keep props stable and announce breaking changes on the board.
