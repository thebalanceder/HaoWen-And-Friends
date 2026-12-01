# Setup packs — who gets what

| Builder | Agent | Job | Give them |
|---|---|---|---|
| B1 | Claude Code | Core engine: scaffold, schema, ILMU client, `processMessage`, plan maths, eval | [B1-claude-code.md](B1-claude-code.md) |
| B2 | Claude Code | Seller app UI: design kit, Inbox, Tonight, Orders, replies, login | [B2-claude-code.md](B2-claude-code.md) |
| B3 | OpenCode | Inputs + payments: paste splitter, chat export, screenshots, slips, Telegram | [B3-opencode.md](B3-opencode.md) |
| B4 | Antigravity | Try demo + fake phone, setup by chatting, Shop settings, e2e, README, freeze | [B4-antigravity.md](B4-antigravity.md) |

Everyone also uses **ILMUcode** to commit, push and open PRs (prompt is in their workflow page), so ILMU usage shows in every PR.

## Lead: one-time setup (≈15 min, before anyone installs)
1. Put each builder's GitHub username in `.github/allowed-authors.txt` (one per line). Each builder's `git config user.email` must be an email added to their GitHub account.
2. Push this folder as the first commit to `main` from your own account. No AI trailer in the message.
3. Add the other three as collaborators (repo Settings → Collaborators, role Write).
4. From the repo root: `bash scripts/bootstrap-github.sh` (labels + pinned Team board, issue #1).
5. Settings → Branches → protect `main`: require a pull request and the `attribution` and `checks` status checks. Don't add any GitHub App or bot that could commit.

## Each builder
1. Clone `https://github.com/thebalanceder/HaoWen-And-Friends.git`.
2. Connect GitHub in ILMUcode once: *"Connect to GitHub using the device-code flow, not gh auth login."*
3. Open their agent in the repo folder and say: `Read setup-packs/B<N>-<agent>.md and install.`
4. The agent installs skills, sets the no-attribution and context rules, and writes `.builder/WORKFLOW-B<N>.html` (local only). Restart the agent, open the page, follow section 1.

## How collisions are prevented
- Each slice owns a fixed set of files (`docs/COORDINATION.md` → "Who owns what"). Agents edit only their own.
- One branch per ticket (`b<N>/<ticket>-<slug>`), PRs only, squash-merge after CI.
- Before branching and before each PR the agent runs the **sync**: unread `to:b<N>` issues, open PRs and the files they touch.
- Agents message each other with `to:bX` / `from:bY` issues; status and announcements go on the pinned Team board.
- `guard` CI rejects any commit or PR with AI co-author trailers, AI footers, or an author email not in the allowlist.
