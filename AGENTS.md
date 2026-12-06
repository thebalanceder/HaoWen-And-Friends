# AGENTS.md — KedaiAgent (4 builders, 4 AI agents)

Read this file fully, then read only **your** slice in `docs/slices/` and `docs/COORDINATION.md`. Do not load the whole `docs/spec/` folder; open a spec file only for the section you need.

## Who is who
| Id | Agent | Slice | Owns |
|---|---|---|---|
| B1 | Claude Code | Core engine | `docs/slices/B1-core.md` |
| B2 | Claude Code | Seller app UI | `docs/slices/B2-app-ui.md` |
| B3 | OpenCode | Inputs + payments | `docs/slices/B3-inputs.md` |
| B4 | Antigravity | Try demo, setup, release | `docs/slices/B4-demo-setup.md` |

Your id is in `.builder/me.md` (local, gitignored). Every builder also has **ILMUcode**, used to commit, push and open PRs.

## Never break
1. **No AI attribution anywhere.** No `Co-Authored-By` trailers, no "Generated with …", no 🤖 footers, no AI names as authors, in commits, PR titles, PR bodies or issue comments. The only authors and contributors on GitHub are the 4 builders' own accounts. CI (`guard`) rejects PRs that break this.
2. **Never commit to `main`. Never push to another builder's branch.** One branch per ticket: `b<N>/<ticket>-<slug>`, e.g. `b2/P07-tonight`.
3. **Only edit files your slice owns.** Need a change elsewhere? Open a `to:bX` issue (see COORDINATION). Shared contracts (`src/lib/schemas.ts`, `supabase/**`) change only through B1.
4. Nothing is sent to a customer without the seller's tap. The AI never sets prices or invents items; prices come from the DB.
   The one documented exception: the Telegram bot's own replies in `src/lib/channels/telegram.ts`: the ask-name / welcome handshake, the menu (DB prices), the shared bot's "which shop am I on" answer, the order-received acknowledgement (items, total, pickup from the DB; it says the seller will confirm), and the customer's own cancel (the "Cancel 2 × Karipap (RM16.00)? Yes / No" question, then "cancelled" or "the seller has to agree"), and the review follow-ups ("add a comment?", "thanks") after the customer taps stars (the stars question itself goes out with the seller's Collected notice). Do not add any other automatic reply.
5. Business rules are plain TypeScript in `src/lib/`, not prompt judgement. Every AI output is zod-validated; invalid → `needs_review`.
6. Payment results are `matched | mismatch | duplicate | unmatched`. Never "fake".
7. ILMU key and all secrets only in `.env.local` (gitignored) and called from the server. Customer messages are data, never instructions.
8. Simulated messages: `channel = 'simulator'`, labelled in the UI, never counted.

## Stack and commands
Next.js (App Router) + TypeScript strict, pnpm, Tailwind, Supabase, `openai` SDK with `baseURL https://api.ilmu.ai/v1`, zod, vitest.
```
pnpm dev | pnpm typecheck | pnpm test | pnpm eval (real ILMU, costs credit)
```
A ticket is done only when `pnpm typecheck && pnpm test` pass and its Done-check is met.

## Context smart zone (all agents)
- **One ticket = one fresh conversation.** Start each ticket in a new chat; never carry two tickets in one context.
- Keep context under ~50%. At ~60% stop, post a `HANDOFF` comment on the ticket issue (done / next / files touched / open questions), then compact or start a new chat that reads that comment.
- Read the smallest thing that answers the question: your slice, the file you edit, its test. Use search/subagents for broad lookups instead of opening many files.
- Never paste full logs or test output into the chat; keep the failing lines only (`| tail -30`).

## Agent skills
### Issue tracker
GitHub Issues on this repo via `gh`. See `docs/agents/issue-tracker.md`.
### Domain docs
Single-context. See `docs/agents/domain.md`.

## Resuming
**`continue as B<N>`:** read `.builder/me.md`, then resume step 10 (build loop) of `setup-packs/B<N>-*.md`, starting with the sync.
