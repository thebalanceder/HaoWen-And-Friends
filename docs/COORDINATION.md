# How the 4 agents work together through GitHub

GitHub is the only shared channel between agents. Nothing is "known" unless it is in an issue, a PR or `main`.

## Labels (made by `scripts/bootstrap-github.sh`)
- Owner: `b1` `b2` `b3` `b4`
- Status: `status:todo` `status:doing` `status:review` `status:blocked`
- Messages: `to:b1` … `to:b4`, `from:b1` … `from:b4`
- `contract` — changes a shared type, schema or component API (needs the owner's OK)
- `ticket` — a work ticket

Issue **#1 "Team board"** is pinned: daily status lines and announcements (contract merged, freeze).

## The sync (run at session start, before branching, before opening a PR)
```bash
git fetch origin --prune
gh issue list --label "to:bN" --state open                       # messages for me (N = my number)
gh issue list --label "bN" --label "status:doing" --state open   # my claimed tickets
gh pr list --state open --json number,title,headRefName,files \
  --jq '.[] | "\(.number) \(.headRefName): \([.files[].path] | join(", "))"'   # who is touching what
gh issue view 1 --comments | tail -40                            # latest board posts
```
If an open PR touches a file you are about to edit, **stop** and message its owner first.

## Day 1: wait for P00 before writing code
B1's P00 (scaffold, `package.json`, `schemas.ts`) is the base everyone builds on. Until the board shows `P00 merged — start building`, B2/B3/B4 only install, make tickets and read their slice. **Never create your own scaffold, `package.json`, `tsconfig` or `schemas.ts`.** Then branch from the fresh `main`.

## Turning your slice into tickets (once, day 1)
Use the `to-tickets` skill on `docs/slices/B<N>-*.md`. Each ticket becomes one GitHub issue:
- title `P07 Tonight + Orders`, labels `ticket`, `b<N>`, `status:todo`
- body: goal, Done-check copied from the slice, files it will touch, `Blocked by: #<n>` for issues owned by others (e.g. B1's P00)

## Doing one ticket
1. **Claim:** `gh issue edit <n> --add-assignee @me --add-label status:doing --remove-label status:todo`, then comment `branch: b<N>/<ticket>-<slug>`.
2. **Branch from fresh main:** `git switch main && git pull --ff-only && git switch -c b<N>/<ticket>-<slug>`.
3. **Build test-first** (`tdd` skill). Small commits on your branch.
4. **Stay current:** after any teammate's PR merges, `git fetch origin && git rebase origin/main`. On a conflict in a file you don't own, keep main's version.
5. **Self-check:** `pnpm typecheck && pnpm test`, Done-check met, `git log origin/main..HEAD` shows only your commits with no AI trailers.
6. **Ship with ILMUcode:** commit, push the branch, open the PR (prompt in your WORKFLOW page). PR body says `Closes #<n>`. Label the issue `status:review`.
7. **Merge:** when CI (`guard` + tests) is green, the author squash-merges their own PR. A PR labelled `contract` waits for an approving comment from the file's owner. Then post one line on the board: `B2 merged P07 Tonight (#14)`.

## Messaging another builder's agent
```bash
gh issue create --title "[B2→B1] need pickup_at on Order type" \
  --label "to:b1,from:b2" --body "What I need, why, which ticket is blocked (#n)."
```
The receiver answers with a comment, does the work in its own PR, and closes the issue with the PR number. Mark your blocked ticket `status:blocked` while you wait and pick another ticket.

## Who owns what (summary)
| Area | Owner |
|---|---|
| Tooling config, `supabase/**`, `src/lib/{schemas,db,ilmu,process,orders,plan,undo,capacity}.ts`, eval | B1 |
| `src/app/(app)/{tonight,inbox,orders}`, `src/components/**`, styles, strings, replies, login | B2 |
| `src/lib/channels/**`, `src/lib/payments.ts`, import/screenshot/slips/telegram routes | B3 |
| Landing, `demo/`, `setup/`, `(app)/shop/`, `e2e/`, `README.md` | B4 |
| `AGENTS.md`, `docs/COORDINATION.md`, `.github/**` | Team lead; change only after a board post |
| `docs/build-log/B<N>.md` | each builder their own |

Adding a dependency: P00 pre-installs everything the spec names, so ask yourself first if you really need a new one. If you do, add it in your own PR with `pnpm add <pkg>`. On a `package.json` or `pnpm-lock.yaml` conflict while rebasing: take main's version of both (`git checkout --ours package.json pnpm-lock.yaml`, since in a rebase "ours" is main), run `pnpm add <your pkg>` again, `git add` both and continue the rebase. Never hand-edit the lockfile.

## Calendar (freeze 7 Dec 12:00)
| Day | B1 | B2 | B3 | B4 |
|---|---|---|---|---|
| 1 Dec | Install, P00 contract merged, P01 | Install, tickets, U0 kit | Install, tickets, P11 parser | Install, tickets, P09 phone on mocks |
| 2 Dec | P02, P03 | P06 Inbox | P06a splitter, P11 done | P09 wired to seed |
| 3 Dec | P04 | P07 Tonight | P10 screenshots | P12 setup chat |
| 4 Dec | P05 eval, P07a plan | P08 replies | P14 slips | P12 settings |
| 5 Dec | Core loop done (all) | P13 | P20 or help | e2e draft |
| 6 Dec | P18, P19 | P15–P17 | P20 | P21 polish |
| 7 Dec | fixes until 12:00 | fixes until 12:00 | fixes until 12:00 | P22 gate, freeze |

Commits must land between 1 and 7 Dec. No commits on 8 Dec.
