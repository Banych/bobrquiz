# Handover (2026-12-24): svoyak («Своя игра») mode, Task 5, the server routes

Paste the prompt below into a new Claude Code session started in `/home/banykinv/Documents/repos/bobrquiz`.

---

## The job
A separate game mode for a New Year's Eve party (2026-12-31, 12 people in one room) is being built on the local branch `feat/svoyak-buzzer`. Tasks 1–4 are built and reviewed. The user approved the updated spec and plan on 2026-12-24, so **build Task 5 now** (5a: new cell types, error codes, language, migration on dev; 5b: routes), then stop and report. Task 6 starts only when the user says so.

## Read first
1. `CLAUDE.md`: layer rules, Prisma v7 setup, testing, pitfalls.
2. `.superpowers/sdd/2026-12-24-svoyak-buzzer-plan/progress.md`: the ledger. Later lines win over earlier ones; the lines from "DECIDED by the user" on are current. Append every ruling you make there.
3. `docs/progress/plans/2026-12-24-svoyak-buzzer-plan.md`: the scope table, "Global Constraints" and Task 5. `docs/progress/plans/2026-12-24-svoyak-mode-design.md`: the rules, "Live state" and "Security".
4. `task-5-brief.md` in the ledger's folder. Briefs 5–7 match the updated plan; generate 8–10 when you get there.
5. Skills: `workflow:lane-full` if its agents are used, `superpowers:subagent-driven-development` with `references/resuming.md` (and `references/fix-loop.md` before any fix round), and `prisma-migrate` before the schema change.

## What is established
- At `b8b96e0` the last code commit; only documents changed after it. The implementer and the reviewer of Task 4 each got 109 files passed, 1 skipped, and 1135 tests passed, 1 skipped. The main session has not run the tests itself, and `yarn build` has not been run on this branch.
- Nothing is pushed. The svoyak migration is on `Quiz-game-dev` only; production is untouched.
- The plan-checker read Tasks 5–10 against the code. Its 13 findings are in the plan. It ran no tests and did not query the database: check that `svoyak_entries` is empty before the migration. Test games made before 5a have no `tvLanguage`; make new ones instead of supporting them.
- Buzzer timing on dev, first press sent to winner saved: 946 ms median with a pool of 2, 648 ms with 24. The target is 1 s on the TV, 95 times in 100. Production is unmeasured.

## Decisions by the user
- All picks are built before the party. Аукцион and Без риска are dropped. English and Russian.
- Chosen on the plan page: **each phone picks its own language and the TV has its own**; **one of the two cards per player**, the other is then gone; the 0.2 s delay for the last winner off by default; the EN/RU names in the spec are fine; start building.
- Pictures are optional and late. Where they go and how they are made is not decided.

## How to execute
- **Stop after every task** — verify passing, review loop closed for a risky task, ledger entry written, doc sweep done — and report the rulings made, then wait for the user's go-ahead. This overrides the skill's default of continuing.
- Work in the main checkout on `feat/svoyak-buzzer`. Merges, PRs, comments and anything on production wait for the user.
- Separate agents build and review each task (the user's choice): Task 5 touches the schema, routes and `proxy.ts`, so use `implementer-capable` and then `task-reviewer-capable`, dispatched without `model`. `src/infrastructure/realtime/**` is capable-tier too.
- Re-check every claim: test counts from your own run, each commit in the range, the files touched. Record `git status --porcelain` and `git rev-parse HEAD` around read-only agents.
- Run `yarn lint`, `yarn test:run` and `yarn build` as separate parallel runs.
- The user allowed starting the dev server. Check that port 3000 is free, set `DATABASE_POOL_MAX=10` and `SESSION_JOIN_RATE_LIMIT=100`, and stop only what you started.
- Never run into auto-compaction: from about 180k tokens, stop at a clean point with the ledger current so the user can press "handoff & clear".
- Show anything that needs the user's review as a visual page. The last one is `.superpowers/brainstorm/110668-1798145379/content/updated-plan.html`.
- No AI attribution. Conventional Commits. Replies short and in plain words.

## What comes next
Task 6 (phone, TV and remote pages, all texts in both languages), then Task 7 (12-phone script, whole-branch and security reviews, PR text). Then Tasks 8–10 as the second PR. The dates and the user's part are in the plan's scope table. Open for Task 7: whether to raise `DATABASE_POOL_MAX` in production, which the user decides.
