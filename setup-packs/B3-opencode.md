# Setup pack B3 — Inputs + payments · OpenCode + ILMUcode

> **Attach this file to OpenCode in your clone of `thebalanceder/HaoWen-And-Friends` and type `install`.** It installs your skills and rules, turns your slice into GitHub tickets, then builds them one sub-session per ticket.

## Your workflow on one page (for you, the human)

**Your job:** Inputs + payments. Your first ticket: **P11 chat export parser**. Freeze **7 Dec 12:00**, and no commits on 8 Dec.

**The loop for every ticket:**
1. **Sync.** The agent reads GitHub: messages for you (`to:b3` issues), open PRs and the files they touch, and the Team board (issue #1).
2. **Claim.** The ticket issue is assigned to you and labelled `status:doing`.
3. **Sub-session.** The ticket is built in its own fresh sub-session on branch `b3/<ticket>-<slug>`, test-first.
4. **Check.** `pnpm typecheck && pnpm test` pass and the ticket's Done-check is met.
5. **Ship with ILMUcode.** You paste the ship prompt (in `.builder/WORKFLOW-B3.html`) into ILMUcode. It commits, pushes and opens the PR.
6. **Merge.** When CI is green, you squash-merge and the agent posts `B3 merged <ticket>` on the board.

**Rules you must keep:**
- **Only the 4 of you show on GitHub.** No `Co-Authored-By`, no "Generated with", no AI names in commits or PRs. CI rejects them.
- **Never commit to `main`.** Never push to someone else's branch.
- **Edit only files your slice owns.** If you need something from another builder, your agent opens a `to:bX` issue.
- **Smart zone.** One ticket per sub-session. Keep context under 50%. At 60% the agent posts a `HANDOFF` comment on the ticket and starts fresh.
- **No secrets in git.** The ILMU key lives in `.env.local` only.

**Your helpers:**
- `.builder/WORKFLOW-B3.html` has every prompt with a Copy button.
- `docs/COORDINATION.md` has the full team rules.

---

**Before `install` (human):** make sure `git config user.email` is an email added to your GitHub account, and your GitHub username is listed in `.github/allowed-authors.txt` (ask the lead if not).

---
**Agent: when the user says "install", do steps 1–10 in order. Keep a ✓/✗ list with one-line notes; you need it for step 7. Don't stop on a ✗ that isn't marked STOP; note it and carry on.**

1. **Repo + GitHub (STOP if it fails).** Run `git remote -v` and `gh repo view --json nameWithOwner`. It must be `thebalanceder/HaoWen-And-Friends`, and `AGENTS.md`, `docs/slices/` and `setup-packs/` must exist after `git pull` (if not, STOP: the lead must push the team kit first). If `gh` isn't installed or signed in, tell the user: "In ILMUcode, say: *Connect to GitHub using the device-code flow, not gh auth login*" (that also sets up `gh`), or install GitHub CLI and run `gh auth login --web`. Wait, then re-check.
2. **Identity.** `mkdir -p .builder` and write `.builder/me.md` containing `I am B3 (Inputs + payments, OpenCode). Slice: docs/slices/B3-inputs.md`. Confirm `.builder/` is in `.gitignore`. Check your GitHub username (`gh api user --jq .login`) appears in `.github/allowed-authors.txt`; if not, ✗ and tell the user to ask the lead.
3. **No AI attribution.** Never add `Co-Authored-By`, "Generated with", or any AI name to commits, PRs or comments. Check `opencode.json` / `~/.config/opencode/opencode.json` for any setting that adds commit trailers or a co-author and turn it off if present; note what you found.
4. **Skills (global, so nothing lands in the repo).** Install with the `skills` CLI for OpenCode:
   ```
   npx skills add mattpocock/skills -g -a opencode
   npx skills add DietrichGebert/ponytail -g -a opencode
   npx skills add forrestchang/andrej-karpathy-skills -g -a opencode
   ```
   If it asks which skills, pick at least `to-tickets`, `tdd`, `diagnosing-bugs`, `code-review`, `handoff` from Matt Pocock. If `-a opencode` isn't accepted, run `npx skills --help` to find the right agent name. If the CLI fails for a repo, `git clone --depth 1` it into a temp folder **outside the repo** and copy each folder that contains a `SKILL.md` into `~/.config/opencode/skills/<name>/`. Verify by listing `~/.config/opencode/skills/` (or wherever the CLI reports) and note the names.
5. **Smart zone.** OpenCode compacts automatically near the limit — don't rely on that. Rules: one ticket per session (`/new` for each ticket); keep context under ~50%; at ~60% run `handoff`, post it as a `HANDOFF` comment on the ticket issue, then `/new` and paste the sync prompt; for parser work feed small fixture files, never whole chat exports, into the chat.
6. **Read your job.** Read `AGENTS.md`, `docs/COORDINATION.md`, `docs/slices/B3-inputs.md`. Nothing else now.
7. **Write the workflow page.** Copy `setup-packs/workflow-template.html` to `.builder/WORKFLOW-B3.html` and replace every `{{…}}`:
   - `{{ID}}` B3 · `{{N}}` 3 · `{{SLICE}}` Inputs + payments · `{{AGENT}}` OpenCode · `{{SLICE_FILE}}` B3-inputs.md
   - `{{BRANCH_EXAMPLE}}` `b3/P11-export-parser`
   - `{{INSTALL_ROWS}}` one `<tr><td>item</td><td>✓ or ✗</td><td>note</td></tr>` per step above
   - `{{RESTART_NOTE}}` "Restart OpenCode once so the new skills load."
   - `{{TICKET_ROWS}}` one row per ticket: P11 (waits on P00 types only; start today), P06a, P10 (B1's P02 callJson), P14 (P03 seed slips), P20 (bonus, last)
   - `{{OWNED}}` the "Files you own" line from the slice, as `<code>` items
   - `{{BUILD_HINT}}` "Write the fixture first (a small real-looking export or screenshot), then the failing test, then the parser. Use the ponytail skill to keep each parser small. Publish each function's signature on the board as soon as it's stable."
   - `{{CONTEXT_TIPS}}` `<li>` items: one ticket per session (`/new`); small fixtures only; at 60% handoff + `/new`; tail test output.
   Check no `{{` is left (`grep -c "{{" .builder/WORKFLOW-B3.html` must print 0), then open it in the browser.

8. **Turn the slice into tickets.** Use the `to-tickets` skill on `docs/slices/` (your slice file) and publish one GitHub issue per ticket, in order. Each issue gets:
   - labels `ticket`, `b3`, `status:todo`
   - a body with the goal, the Done-check copied word for word, the files it will touch, and `Blocked by: #n` for any issue owned by another builder
   Skip tickets that already exist (`gh issue list --label b3`). Post on issue #1: `B3 tickets ready: #a–#b`.
9. **Report and confirm (STOP).** Show the ✓/✗ list and the ticket issue numbers. Ask: "Install done. Start building with sub-sessions now?" Wait for a yes.
10. **Build loop (you are the orchestrator).** Repeat until no startable ticket is left:
    1. Run the sync from `docs/COORDINATION.md` and answer any `to:b3` message first.
    2. Pick the first open `b3` ticket with no open blockers whose files aren't touched by an open PR. Claim it: assign yourself, add `status:doing`, and comment the branch name.
    3. Start one **subagent per ticket** with the task tool (the `general` subagent), giving it the ticket prompt below. It runs as a child session (the user can switch to it with the session keys). Subagents share this folder, so run **one at a time**. You (main session) stay the orchestrator: you never write ticket code yourself.
       **Ticket prompt:** "You are B3. Build only GitHub issue #<n>. Read AGENTS.md and the issue, nothing more. `git switch main && git pull --ff-only && git switch -c b3/<ticket>-<slug>`. Work test-first with the tdd skill and touch only files listed in the issue. Keep context under 50%; at 60% post a HANDOFF comment on the issue and stop. Finish with `pnpm typecheck && pnpm test`, check the Done-check, `git rebase origin/main`, and write the PR body to `.builder/pr-<ticket>.md` from `.github/pull_request_template.md`. Do not push. Reply in 5 lines: what changed, test result, Done-check result, files touched, open questions."
    4. When the child session reports back, check its 5-line reply against the Done-check. If it fails, send it back once with the specific gap.
    5. Tell the user: "Ticket <n> ready on branch `b3/…`. Paste the **Ship** prompt from your workflow page into ILMUcode." Label the issue `status:review`. While waiting, start the next startable ticket if its files don't overlap.
    6. When the user says it's merged, close the issue, post `B3 merged <ticket> (#pr)` on issue #1, and continue.
    7. If you are blocked (waiting on another builder), label the ticket `status:blocked`, open a `to:bX` issue, and move to the next ticket.
    8. If your own context passes ~60%, post a `HANDOFF` comment on issue #1 with the state of each ticket, then tell the user to start a new chat and say `continue as B3`.
