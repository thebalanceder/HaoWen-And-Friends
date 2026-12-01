# Setup pack B1 — Core engine · Claude Code + ILMUcode

> **Attach this file to Claude Code in your clone of `thebalanceder/HaoWen-And-Friends` and type `install`.** It installs your skills and rules, turns your slice into GitHub tickets, then builds them one sub-session per ticket.

## Your workflow on one page (for you, the human)

**Your job:** Core engine. Your first ticket: **P00 contract (today, everyone waits on it)**. Freeze **7 Dec 12:00**, and no commits on 8 Dec.

**The loop for every ticket:**
1. **Sync.** The agent reads GitHub: messages for you (`to:b1` issues), open PRs and the files they touch, and the Team board (issue #1).
2. **Claim.** The ticket issue is assigned to you and labelled `status:doing`.
3. **Sub-session.** The ticket is built in its own fresh sub-session on branch `b1/<ticket>-<slug>`, test-first.
4. **Check.** `pnpm typecheck && pnpm test` pass and the ticket's Done-check is met.
5. **Ship with ILMUcode.** You paste the ship prompt (in `.builder/WORKFLOW-B1.html`) into ILMUcode. It commits, pushes and opens the PR.
6. **Merge.** When CI is green, you squash-merge and the agent posts `B1 merged <ticket>` on the board.

**Rules you must keep:**
- **Only the 4 of you show on GitHub.** No `Co-Authored-By`, no "Generated with", no AI names in commits or PRs. CI rejects them.
- **Never commit to `main`.** Never push to someone else's branch.
- **Edit only files your slice owns.** If you need something from another builder, your agent opens a `to:bX` issue.
- **Smart zone.** One ticket per sub-session. Keep context under 50%. At 60% the agent posts a `HANDOFF` comment on the ticket and starts fresh.
- **No secrets in git.** The ILMU key lives in `.env.local` only.

**Your helpers:**
- `.builder/WORKFLOW-B1.html` has every prompt with a Copy button.
- `docs/COORDINATION.md` has the full team rules.

---

**Before `install` (human):** make sure `git config user.email` is an email added to your GitHub account, and your GitHub username is listed in `.github/allowed-authors.txt` (ask the lead if not).

---
**Agent: when the user says "install", do steps 1–10 in order. Keep a ✓/✗ list with one-line notes; you need it for step 7. Don't stop on a ✗ that isn't marked STOP; note it and carry on.**

1. **Repo + GitHub (STOP if it fails).** Run `git remote -v` and `gh repo view --json nameWithOwner`. It must be `thebalanceder/HaoWen-And-Friends`, and `AGENTS.md`, `docs/slices/` and `setup-packs/` must exist after `git pull` (if not, STOP: the lead must push the team kit first). If `gh` isn't signed in, tell the user: "In ILMUcode, say: *Connect to GitHub using the device-code flow, not gh auth login*", or run `gh auth login --web` themselves. Wait, then re-check.
2. **Identity.** `mkdir -p .builder` and write `.builder/me.md` containing `I am B1 (Core engine, Claude Code). Slice: docs/slices/B1-core.md`. Confirm `.builder/` is in `.gitignore`. Check your GitHub username (`gh api user --jq .login`) appears in `.github/allowed-authors.txt`; if not, ✗ and tell the user to ask the lead.
3. **No AI attribution.** Confirm the repo's `.claude/settings.json` has `"attribution": {"commit": "", "pr": ""}` and `"includeCoAuthoredBy": false`. Also add the same two keys to the user's `~/.claude/settings.json` (merge; keep everything else). From now on never add `Co-Authored-By` or "Generated with" to any commit, PR or comment.
4. **Skills.** Run, one at a time, and note each result:
   ```
   claude plugin marketplace add mattpocock/skills
   claude plugin install mattpocock-skills@mattpocock
   claude plugin marketplace add obra/superpowers-marketplace
   claude plugin install superpowers@superpowers-marketplace
   claude plugin marketplace add DietrichGebert/ponytail
   claude plugin install ponytail@ponytail
   ```
   If a marketplace name differs, run `claude plugin marketplace list` and use the name it shows. Skills you'll use: `to-tickets`, `tdd`, `codebase-design`, `domain-modeling`, `diagnosing-bugs`, `code-review`, `handoff` (Matt Pocock); `systematic-debugging`, `verification-before-completion` (Superpowers); `ponytail` (smallest change that works).
5. **Smart zone.** Tell the user: type `/context` any time to see how full the context is (keep it under ~50%). Rules to follow (also in AGENTS.md): one ticket per chat; at ~60% context run the `handoff` skill and post its summary as a `HANDOFF` comment on the ticket issue, then tell the user to `/clear` and paste the sync prompt; use the Explore subagent for wide searches.
6. **Read your job.** Read `AGENTS.md`, `docs/COORDINATION.md`, `docs/slices/B1-core.md`. Do not read the rest of `docs/spec/` now.
7. **Write the workflow page.** Copy `setup-packs/workflow-template.html` to `.builder/WORKFLOW-B1.html` and replace every `{{…}}`:
   - `{{ID}}` B1 · `{{N}}` 1 · `{{SLICE}}` Core engine · `{{AGENT}}` Claude Code · `{{SLICE_FILE}}` B1-core.md
   - `{{BRANCH_EXAMPLE}}` `b1/P04-process-message`
   - `{{INSTALL_ROWS}}` one `<tr><td>item</td><td>✓ or ✗</td><td>note</td></tr>` per step above
   - `{{RESTART_NOTE}}` "Restart Claude Code once so the new skills load."
   - `{{TICKET_ROWS}}` one row per ticket in the slice: P00 (waits on nothing, **ship first, today**), P01, P02, P03, P04, P05, P07a, then P18, P19 as extras
   - `{{OWNED}}` the "Files you own" line from the slice, as `<code>` items
   - `{{BUILD_HINT}}` "For P04 test through the processMessage seam with recorded ILMU fixtures and a real test DB; never test prompt text. Answer to:b1 issues before starting."
   - `{{CONTEXT_TIPS}}` `<li>` items: one ticket per chat; `/context` shows the zone; at 60% run handoff, post HANDOFF on the issue, `/clear`; Explore subagent for wide searches; tail test output.
   Check no `{{` is left (`grep -c "{{" .builder/WORKFLOW-B1.html` must print 0), then open it (`start .builder/WORKFLOW-B1.html` on Windows, `open` on macOS).

8. **Turn the slice into tickets.** Use the `to-tickets` skill on `docs/slices/` (your slice file) and publish one GitHub issue per ticket, in order. Each issue gets:
   - labels `ticket`, `b1`, `status:todo`
   - a body with the goal, the Done-check copied word for word, the files it will touch, and `Blocked by: #n` for any issue owned by another builder
   Skip tickets that already exist (`gh issue list --label b1`). Post on issue #1: `B1 tickets ready: #a–#b`.
9. **Report and confirm (STOP).** Show the ✓/✗ list and the ticket issue numbers. Ask: "Install done. Start building with sub-sessions now?" Wait for a yes.
10. **Build loop (you are the orchestrator).** Repeat until no startable ticket is left:
    1. Run the sync from `docs/COORDINATION.md` and answer any `to:b1` message first.
    2. Pick the first open `b1` ticket with no open blockers whose files aren't touched by an open PR. Claim it: assign yourself, add `status:doing`, and comment the branch name.
    3. Launch one **subagent per ticket** with the Agent/Task tool, `isolation: worktree`, giving it the ticket prompt below. Run at most 2 at once and only when their files don't overlap; otherwise one at a time. You (main session) stay the orchestrator: you never write ticket code yourself.
       **Ticket prompt:** "You are B1. Build only GitHub issue #<n>. Read AGENTS.md and the issue, nothing more. `git switch main && git pull --ff-only && git switch -c b1/<ticket>-<slug>`. Work test-first with the tdd skill and touch only files listed in the issue. Keep context under 50%; at 60% post a HANDOFF comment on the issue and stop. Finish with `pnpm typecheck && pnpm test`, check the Done-check, `git rebase origin/main`, and write the PR body to `.builder/pr-<ticket>.md` from `.github/pull_request_template.md`. Do not push. Reply in 5 lines: what changed, test result, Done-check result, files touched, open questions."
    4. When the subagent panel reports back, check its 5-line reply against the Done-check. If it fails, send it back once with the specific gap.
    5. Tell the user: "Ticket <n> ready on branch `b1/…`. Paste the **Ship** prompt from your workflow page into ILMUcode." Label the issue `status:review`. While waiting, start the next startable ticket if its files don't overlap.
    6. When the user says it's merged, close the issue, post `B1 merged <ticket> (#pr)` on issue #1, and continue.
    7. If you are blocked (waiting on another builder), label the ticket `status:blocked`, open a `to:bX` issue, and move to the next ticket.
    8. If your own context passes ~60%, post a `HANDOFF` comment on issue #1 with the state of each ticket, then tell the user to start a new chat and say `continue as B1`.
