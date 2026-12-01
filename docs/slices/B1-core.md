# Slice B1 — Core engine (Claude Code)

You own the data model and the brain: scaffold, ILMU client, schema, `processMessage`, plan maths, eval. Everyone else builds on your contracts, so **P00 ships first, today**.

Full spec: [../spec/SPEC.md](../spec/SPEC.md). Schema: [../spec/04-Backend-Schema.md](../spec/04-Backend-Schema.md). Rules: [../../AGENTS.md](../../AGENTS.md).

## Files you own
`package.json`, lockfile, `tsconfig.json`, `next.config.*`, `vitest.config.*`, `supabase/**`, `src/lib/{schemas,db,ilmu,process,orders,plan,undo,capacity}.ts`, `scripts/eval.ts`, `tests/core/**`, `tests/fixtures/ilmu/**`, `docs/build-log/B1.md`.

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

## You serve others
B2 needs `dayPlan`, order queries. B3 needs `NormalizedMessage`, `processMessage`, `callJson`. B4 needs `ShopConfig`, the seed, and a `cloneDemoShop(userId)` SQL function (add it in P03). Answer `to:b1` issues first thing every session.
