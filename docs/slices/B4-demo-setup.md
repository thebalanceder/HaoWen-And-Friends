# Slice B4 — Try demo, setup chat, shop settings, release (Antigravity)

You own what judges touch first (landing + Try demo + fake phone), how a new seller sets up a shop, the Shop/Settings tab, and the final release: end-to-end browser checks, README, freeze gate. Antigravity's built-in browser agent makes you the team's tester on the live URL.

Full spec: [../spec/SPEC.md](../spec/SPEC.md). Rules: [../../AGENTS.md](../../AGENTS.md).

## Files you own
`src/app/page.tsx` (landing), `src/app/demo/**`, `src/app/setup/**`, `src/app/(app)/shop/**`, `src/lib/{setup,demo}.ts`, `src/app/api/{setup,simulator,demo}/**`, `e2e/**`, `README.md`, `docs/build-log/B4.md`.

## Tickets (in order)

- **P09 Try demo.** **Taken by B1 (#35).** Anonymous sign-in; each visitor gets a private copy of both demo shops (B1's `cloneDemoShop`, `expires_at` +24 h) and a shop switcher. Fake phone on the left (messages labelled "simulated", never counted). Paste sample chats + Reset demo buttons. Scheduled cleanup. Build the phone + layout on mock data today; wire it once P03 lands.
  Done-check: two private windows see only their own data; loads < 10 s on the live URL; Paste sample chats fills Tonight; Reset restores the seed.
- **P12 Setup by chatting + Settings.** First-run chat (BM or English) with a live draft card; price-list photo → items; tone from 3 past replies; business type. Nothing saved until Save. Settings forms edit the same `ShopConfig`.
  Done-check: new shop set up by chat in < 5 min; nothing in DB before Save; Settings edits show in the plan.
- **P21 Polish + error states (6 Dec).** Run a design pass at 375 px with B2; visible copy for `ai_paused`, 402 and bad input across the app (file an issue to the owner for each fix outside your files).
  Done-check: no console errors on main flows; every error state has copy.
- **P22 Freeze gate (7 Dec, before 12:00).** `e2e/` browser check on the live URL: open Try demo → Paste sample chats → Tonight fills → approve a draft. README: who it's for, honest channels, tools used, eval score, future work.
  Done-check: e2e passes on live URL; README has eval score + e2e result.

## You serve others
You are the release captain on 7 Dec: you announce the freeze on the board and nobody merges after it except your README/gate PR.
