# Handover (2026-12-24): svoyak («Своя игра») mode, close Task 6 (screens), then Task 7

Paste the prompt below into a new Claude Code session started in `/home/banykinv/Documents/repos/bobrquiz`.

---

## The job
A separate game mode for a New Year's Eve party (2026-12-31, 12 people in one room) is being built on the local branch `feat/svoyak-buzzer`. Tasks 1–5 (tables, rules, service, broadcasts, routes) are built and reviewed. **Task 6 (phone, TV and remote screens)** is built and committed, but not reviewed. This session verifies it, has it reviewed, closes the fix loop, and then **stops so the user can play a round on a phone**. Task 7 starts only when the user says so. This file replaces `handover-svoyak-routes.md`.

## Read first
1. `CLAUDE.md`: layer rules, testing, pitfalls (dev server and e2e).
2. `.superpowers/sdd/2026-12-24-svoyak-buzzer-plan/progress.md`: the ledger. Later lines win. Append every ruling you make there.
3. `task-6-brief.md` and, if it is there, `task-6-report.md` in the ledger's folder.
4. `docs/progress/plans/2026-12-24-svoyak-buzzer-plan.md` ("Global Constraints", Tasks 6 and 7) and `docs/progress/plans/2026-12-24-svoyak-mode-design.md` ("Screens", "Live state", "Security").
5. Skills: `workflow:lane-full`, `superpowers:subagent-driven-development` with `references/resuming.md` (and `references/fix-loop.md` before any fix round).

## What is established
| Point | Commit | `yarn test:run` | Lint | Build |
|---|---|---|---|---|
| Task 5 closed, `master` merged in | `14df6c3` | 1297 passed, 1 skipped, exit 0 | 0 errors | exit 0 |

- Main session's own runs. After Task 6 the number of tests must be higher.
- The routes have run only against mocks. Task 6's browser check is their first run on the dev database and real Realtime.
- Both svoyak migrations are on `Quiz-game-dev` only. Before the production one, `svoyak_entries` must be empty there.
- Next.js 16.4.6 was merged to `master` and deployed (PR 186). Its local worktree `.claude/worktrees/next-16-4-6` and branch `chore/next-16-4-6` are finished and can be removed.
- If `yarn build` ever stops on a Next.js security notice, that is a reminder shown only to coding agents; run it again and tell the user which advisories apply.

## Task 6 is built, not reviewed
Commit `11bc2b1` (base `14df6c3`). Main session's own runs: Tests  1441 passed | 1 skipped (1442), exit 0; lint exit 0; build exit 0. Not repeated yet: the browser check. Read `task-6-report.md`, its concerns first. One change to make in the fix round: a guest who scans the QR again must get their seat back instead of "name taken". A test in `question.test.ts` ("should randomize options") fails by chance about 1 time in 24.

## Closing Task 6
- Browser check, meant to be run again with one command against a dev server: `/tmp/claude-1000/s/651611966372/scratchpad/svoyak-check.mts`, screenshots in `/tmp/claude-1000/s/651611966372/scratchpad/svoyak-shots/`. A reboot can clear that folder.
- Run lint, tests and build yourself, in parallel. Run the browser check, look at the screenshots, and compare the timing with the target: winner's name on the TV within 1 s, 95 times in 100.
- Then `task-reviewer-capable`: client lifecycles, realtime subscription, races, and that no question, answer or cell type reaches a phone.
- Then give the user simple steps to try it on a real phone. Not decided: the phone must reach the dev server over Wi-Fi, or the user wants a preview deploy, which would need a push and the user's OK.

## How to execute
- **You are the manager session.** The rules are in the ledger under "MANAGER + SUB-SESSIONS", on top of the mixed workflow: follow both. In short: agents build and review, you dispatch, verify, merge and talk to the user; at most two builders at once, and only on work that shares no files.
- Stops: after Task 6 for the phone test, before each PR, for anything on production, for a ruling only the user can make, or for an Important finding that cannot be closed. While the user tests, prepare work that does not depend on the result.
- First thing to plan with it: whether Task 8 (paste a pack) can be built in a worktree while the user tests Task 6 on a phone, and whether PR C (editor, clips) can run beside PR D (special cells). Check the real file overlap first.
- `feat/svoyak-buzzer` is the feature branch, in the main checkout; a second builder gets a worktree cut from it. PR merges, PRs, comments and anything on production wait for the user.
- **Live page for the user:** start it with `node /home/banykinv/.local/share/bobrquiz-live/server.mjs` (http://localhost:4321) if it is not running, and update `/home/banykinv/.local/share/bobrquiz-live/now.json` in plain words whenever a task, agent, review or stop begins or ends.
- Agents by name, without `model`: `implementer-capable`, then `task-reviewer-capable`.
- Re-check every claim: test counts from your own run, each commit in the range, the files touched. Record `git status --porcelain` and `git rev-parse HEAD` around read-only agents.
- The dev server may be started by the session: port 3000 free, `DATABASE_POOL_MAX=10`, `SESSION_JOIN_RATE_LIMIT=100`; stop only what you started.
- Be aware of the context size and suggest a handoff when it makes sense, at a clean point with the ledger current. There is no fixed token limit (the user, 2026-12-24).
- No AI attribution. Conventional Commits. Replies short and in plain words.

## What comes next
Task 7: the 12-phone script, whole-branch and security reviews, CLAUDE.md (code map, and a layer exception for the view mappers the svoyak routes import), and the PR text. The user decides whether to raise `DATABASE_POOL_MAX` in production. Then Tasks 8–10 as the second PR.
