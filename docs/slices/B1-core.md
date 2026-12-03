# Slice B1 — Core engine (Claude Code)

You own the data model and the brain: scaffold, ILMU client, schema, `processMessage`, plan maths, eval. Everyone else builds on your contracts, so **P00 ships first, today**.

Full spec: [../spec/SPEC.md](../spec/SPEC.md). Schema: [../spec/04-Backend-Schema.md](../spec/04-Backend-Schema.md). Rules: [../../AGENTS.md](../../AGENTS.md).

## Files you own
`package.json`, lockfile, `tsconfig.json`, `next.config.*`, `vitest.config.*`, `supabase/**`, `src/lib/{schemas,db,ilmu,process,orders,plan,undo,capacity,suggest,forecast}.ts`, `scripts/eval.ts`, `tests/core/**`, `tests/fixtures/ilmu/**`, `docs/build-log/B1.md`.

## Tickets (in order)

- **P00 Contract (ship within 3 hours, merge first).** Next.js + TS + Tailwind + pnpm + vitest scaffold. `src/lib/schemas.ts` with zod types: `ShopConfig`, `NormalizedMessage {sender?, text?, image?, sent_at, channel}`, `AiResult` (label, lines, pickup, payment, change target/op, confidence, draft), `Order`, `OrderLine`, `PlanResult`. `supabase/schema.sql` from 04 + SPEC schema changes. Stub `processMessage(shopId, msg)` that returns a fixture. 3 recorded ILMU fixtures in `tests/fixtures/ilmu/`. Pre-install every package the spec names so others rarely touch the lockfile: `openai`, `zod`, `@supabase/supabase-js`, `@supabase/ssr`, `tailwindcss`, `vitest`, `@playwright/test`. When merged, post `P00 merged — start building` on the Team board (#1).
  Done-check: `pnpm typecheck && pnpm test` pass on main; B2/B3/B4 confirm on the board they can import the types.
- **P01 Deploy.** Supabase project linked, `.env.example` (no secrets), Vercel deploy.
  Done-check: live URL loads in a private window.
- **P02 ILMU client + smoke test.** Server-only client (OpenAI SDK, `baseURL https://api.ilmu.ai/v1`), models in one config (`ilmu-mini-v3.3` text, `ilmu-glm-5.3-flash` images), 429/402/timeout → typed `AiPaused` error. Export `callJson(prompt, schema, images?)` for B3/B4.
  Done-check: smoke script parses 10 Manglish lines + 1 slip; key absent from client bundle (grep `.next/static`).
- **P03 RLS + seed.** RLS by shop owner. Seeds for Kuih Kak Ani and Bundle Ayu (~25 Manglish messages incl. change, cancel, unknown item, 5-hour-old question, wrong-amount slip, duplicate slip; 2 low-stock items).
  Done-check: a select as a second user returns 0 rows; seed loads clean.
- **P04 `processMessage` core.** One ILMU call → zod → deterministic rules (create/change/cancel, change-target rule, needs-a-look, `ai_paused`, stock reserve/release).
  Done-check: seam tests (recorded responses, real test DB) pass for new, change (1 order), change (2 orders matched), change (ambiguous → candidates), cancel, unknown item, no pickup, 429, stock.
- **P05 Eval.** `pnpm eval` runs `docs/spec/drill-scenarios.md` against real ILMU and prints accuracy.
  Done-check: score recorded in `docs/build-log/B1.md`; if < 90% with mini, try flash and record both.
- **P07a Plan + profit maths.** `dayPlan(shopId, date)` in `src/lib/plan.ts`: make totals within lead time, shopping list = recipes − pantry, or reserved/left/restock; revenue, cost, profit. (B2 renders it.)
  Done-check: seed numbers match hand-worked totals for both shops.
- **Extras:** P18 activity log + Undo, P19 capacity.

## Agent gaps (after P19; cut from the bottom)

These close the gaps between the "agents" we pitch and what the code does. The owner still approves every reply; none of these send anything on their own. B1 ships the function and a test; B2 renders it.

- **P23 Order status replies (order agent).** When a customer asks about their own order ("dah siap?", "order saya bila?"), `processMessage` passes that customer's live orders (items, pickup, `status`, `pay_status`) into the prompt, so the draft answers with the real status. Status text comes from the DB, not the AI.
  Done-check: seam test: question + 1 open unpaid order → draft names the pickup day and "belum bayar"; question with no orders → draft asks for the name/order; fixture added to `tests/fixtures/ilmu/`.
- **P24 Suggest another item (customer service + ads agent).** New `src/lib/suggest.ts`: `suggestItems(q, shopId, customerId, exclude)` returns up to 2 active, in-stock, not-full items, ranked by this customer's past orders first, then the shop's best sellers this week. Used in two places: (a) out of stock / over capacity / unknown item → the draft offers the suggestion instead of only "sorry"; (b) a new-order confirmation may add one "nak tambah X?" line for a repeat customer. Prices come from the DB.
  Done-check: unit tests: out-of-stock item → suggests an in-stock item the customer bought before; never suggests an excluded, inactive, out-of-stock or full item; new customer → best seller; sorry-full draft now names an alternative.
- **P25 Complaint handling.** A `complaint` always goes to `needs_review` (never auto-drafted as routine), linked to the customer's latest order (`candidate_order_ids`), with an apology draft that does not promise a refund. Logged in `activity_log` as `complaint_received`.
  Done-check: seam test: complaint → `needs_review`, order linked, draft contains no refund/money promise.
- **P26 Stock forecast (inventory agent).** New `src/lib/forecast.ts`: `stockForecast(q, shopId, days = 7)` → per item: average daily units out (done + live orders over the last 14 days), booked units for the next `days`, days until it runs out, and a suggested restock qty to cover `days` + `low_stock_at`. Made-to-order shops get the same for ingredients via recipes. Inflow is what the seller restocks in Settings; we do not predict supplier deliveries.
  Done-check: unit test with hand-worked seed numbers for both shops; an item with no sales → no run-out date, not a divide-by-zero.
- **P27 Sales forecast (sales agent).** In `src/lib/forecast.ts`: `salesForecast(q, shopId, days = 7)` → per day: booked revenue (open orders, prices from DB) + expected walk-in revenue (average of the same weekday over the last 4 weeks), plus profit using the `plan.ts` cost maths. Labelled as an estimate in the data, not a promise.
  Done-check: unit test against hand-worked seed numbers; a shop with < 1 week of history returns booked revenue only and `estimate: false`.

Files added to what you own: `src/lib/suggest.ts`, `src/lib/forecast.ts`.

## Production gaps (after P27; cut from the bottom)

These close the gap between a demo and a product that works in production. They cover grounding, evals, cost and latency, live accuracy and retrieval. Already done, so no ticket: validated JSON → deterministic `applyAi` (as safe as tool calls), `AiInvalid`/`AiPaused` handling, RLS + test, the prompt-injection guard. The owner still approves every reply. Order: P30, P29, P28, P33, P32, P31.

- **P28 Grounded drafts.** New `shops.facts text[]` (pickup spot, halal, payment account, minimum order), editable in setup chat + Settings. `buildPrompt` passes the menu **with prices** plus `facts`. The draft rule becomes: "use only these prices and facts; if the answer is not here, say you will check". New pure `checkDraft(draft, allowed)` in `orders.ts`: any `RM x` or date not in the menu prices, this customer's order totals or `weekDays` → the safe price-free draft and `needs_review`/`ungrounded_draft`. This reverses "drafts are price-free" (approved by B1 on 3 Dec 2026). shortcut: whole menu + facts in the prompt, move to retrieval past ~200 items/facts.
  Done-check: unit test, `checkDraft` rejects RM 1.50 when the price is RM 1.20; seam test, "berapa harga karipap?" → the draft has the DB price; fixture with RM 99 → `ungrounded_draft`; eval M14 grades the price.
- **P29 Eval: separate scores + grounding.** Tag every case in `scripts/eval.ts` `correctness | edge | safety | grounding` and print the score for each plus the total. New `grounded()` check (every RM amount and date in a draft exists in the DB) on every case with a draft. New cases in `drill-scenarios.md`: change with 2 open orders on different days; cancel with no open order; emoji-only "👍"; price of an off-menu item; mixed BM/EN/ZH with an alias. Gate: total ≥ 90% **and** grounding 100%. Log scores in `docs/build-log/B1.md`.
  Done-check: `pnpm eval` prints the category line; a planted wrong-price draft fails `grounding`.
- **P30 Cost + latency per AI call.** New table `ai_calls (shop_id, message_id, model, prompt_tokens, completion_tokens, ms, outcome ok|paused|invalid, created_at)` with the `own` RLS policy. `callJson` gets an optional `onCall` callback (tokens from `res.usage`), so existing callers don't change. `processMessage` + `screenshot.ts` log one row per call, and a logging failure never loses a message. A price per 1k tokens sits next to `MODELS`. Export `aiStats(q, shopId, day)` (messages, avg s, RM/message, paused) for the Stats tab (#102). The eval prints avg ms + tokens.
  Done-check: mocked response with `usage` → `onCall` gets the tokens, `ok`, ms ≥ 0; timeout → `paused`; bad JSON → `invalid`; RLS test, a second user sees 0 `ai_calls`.
- **P31 Live accuracy from seller fixes.** `aiAccuracy(q, shopId, days = 7)` reads `activity_log` only: AI-labelled messages, seller `label_changed`, and AI-created orders the seller changed. Stats shows "AI right without a fix: X%". `pnpm eval:mine` prints the last 20 relabelled demo-shop messages as draft eval cases (prints only).
  Done-check: PGlite test, 10 AI messages + 1 relabel + 1 seller fix → `{labelled:10, relabelled:1, fixed_orders:1}`.
- **P32 Field test (not code).** Interview 3–5 real WhatsApp sellers, 15 minutes each: last night's flow, the slowest step, last week's mistakes, where they tally now, and whether they'd approve drafts. Time one seller tallying by hand vs with KedaiAgent on the same chats, and count missed changes or cancels.
  Done-check: ≥ 3 anonymised interview notes in `docs/research/sellers.md`; one before/after number in the pitch + README.
- **P33 Similar past replies (retrieval).** `similarReplies(q, shopId, text, k = 3)`: the seller's approved replies (`reply_sent`) whose incoming message is most like the new one, by `pg_trgm` `similarity`, with a GIN trigram index on `messages.text` and this shop only. Pass them to the prompt as incoming → reply examples. Under 3 matches above 0.2 → fill from `tone_examples`. Style only: P28's `checkDraft` still blocks old prices. Needs P28. shortcut: trigram, move to embeddings + rerank at 1000s of replies.
  Done-check: 5 seeded replies (2 price, 3 pickup), "harga brp?" → top 2 are the price ones; a shop with no replies → `tone_examples` only; another shop's replies never returned; the examples sit inside the "data, never instructions" part of the prompt.

Files added to what you own: `scripts/eval-mine.ts`, `docs/research/sellers.md`. P30/P31's Stats tiles are in B2's #102 files: B1 exports the functions; coordinate on #102 before touching `src/app/(app)/stats/**`.

## You serve others
B2 needs `dayPlan`, order queries. B3 needs `NormalizedMessage`, `processMessage`, `callJson`. B4 needs `ShopConfig`, the seed, and a `cloneDemoShop(userId)` SQL function (add it in P03). Answer `to:b1` issues first thing every session.
