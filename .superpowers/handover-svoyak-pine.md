# DONE: handover (2026-12-25), svoyak new look, PR 1 (TV and phones)

**Do not continue from this file.** The plan below was approved and built on 2026-12-25; `progress.md` next to the
buzzer plan has the record. "Decisions" and "Still open" may still help with PR 2.

Start a Claude Code cloud session on `Banych/bobrquiz`, branch `docs/svoyak-editor-merged`, and say:
"Read `.superpowers/handover-svoyak-pine.md` and continue from it."

---

## The job
Put the approved "pine" design on the svoyak TV, phones and join page (PR 1). The design is approved; the PR 1 plan below was shown twice and has no OK yet, and no app code has changed. Get the user's OK, build it, and stop with the PR text shown, before opening the PR. PR 2 (remote, editor, lists) and clip uploading come after.

## Read first
1. `docs/progress/plans/assets/2026-12-25-svoyak-pine.html`: the approved design, a clickable page. Its CSS holds the exact colours (`.Pc`, `.G`); its script the 12 player colours (`PC`), motion timings (`M`) and sounds (`N`, `play`, set `E` = "Soft notes").
2. `.superpowers/sdd/2026-12-24-svoyak-buzzer-plan/progress.md`, from "PR 190 MERGED" to the end. Later lines win; its `/home/...` design paths exist only on the user's computer. Append rulings and progress there.
3. `docs/progress/plans/2026-12-24-svoyak-mode-design.md`: "Screens", "Rules of the game", "Order of work".
4. `docs/progress/plans/2026-12-24-svoyak-buzzer-plan.md`: "Scope" and "Global Constraints".
5. `CLAUDE.md`: "Svoyak" in the code map, and "Testing".
6. Code: `src/components/svoyak/` `tv-screen.tsx`, `phone-screen.tsx`, `join-form.tsx`, `question-text.tsx`, `pack-tv-preview.tsx`; `src/lib/` `svoyak-sound.ts`, `svoyak-board.ts`, `svoyak-text.ts`; `src/hooks/use-svoyak-buzzer.ts`; `src/application/mappers/svoyak-views.ts`; `src/application/dtos/svoyak.dto.ts` (`PublicSeatSchema`); `src/app/globals.css`, `src/app/layout.tsx`; `src/components/brand/beaver-mascot.tsx`.

## Plan for PR 1 (waiting for the OK)
1. Record the look in the design document (the page itself is already saved).
2. Pine theme and Onest font with Cyrillic, for this mode only.
3. Colour per seat from the server, by join order with removed seats counted, with tests.
4. A function that names the moment to animate by comparing two views, with tests.
5. TV screens with motion and the "Soft notes" sounds.
6. Phone screens and the join page.
7. A full game in a browser with several phones; lint, tests, build.
8. One whole-branch review, then the PR text.

Done when: the screens match the page for everything the game does today; colours stay fixed all game on every device, even after a removal; the first press floods the TV with the winner's colour and name at once; it works in English and Russian, with 1 to 30 players, on an 8 × 8 board and with reduced motion. The normal quiz is unchanged.

## What is established
- The pack editor (PR #190) is merged and live. Last full run, on its final code: `yarn test:run` 1727 passed, 1 skipped; `yarn lint` 0 errors, 5 warnings; `yarn build` passed; all exit 0. Not repeated since.
- From reading the code:
  - `toPublicView` leaves removed seats out, so a colour taken from the list position would shift.
  - The views seem to have no winner once the answer is shown (inferred, not tested), so the TV must remember it.
  - Dialogs and selects may render outside a screen's wrapper, so the theme must reach them too (not checked).
  - The root layout loads Geist with only the `latin` subset.
- The sounds were never listened to by an agent.

## Decisions
- User: pine background, soft player colours, thick keys that stay pushed in, a round buzzer, a player's colour flooding the TV on a press. The whole page is approved, editor included.
- Mine, shown to the user, revisitable: motion never delays the buzzer or the winner's name; reduced motion gets simple changes; colours repeat after 12 players, with the name always beside the colour; a TV reload while an answer shows gives plain pine; the small QR beside the scores stays; the app's beaver replaces the sketch; a tap anywhere around the round button counts.

## What is different in the cloud
- Expected, not checked: there is no `.env.local`, so no dev database and no sign-in. Lint and unit tests should not need them; for `yarn build` use the placeholder values in `.github/workflows/ci.yml`. Don't ask for secrets in chat.
- So the full game in a browser (step 7) probably has to run on the user's computer. If it wasn't run, say so in the ledger and the PR text; never report it as done.
- The build downloads Google fonts. If the network blocks that, report it.
- The user's personal rules, workflow plugin and live page (`now.json`) may be missing. If no `# Workflow:` text was injected, say so; the rules below still hold.

## Rules
- Ship profile, standard lane: no app edits before the user's OK on the plan; tests with the code; one read-only whole-branch review before the PR (`task-reviewer-capable` with no `model` set, if it exists there). Compare `git status --porcelain` and `git rev-parse HEAD` before and after it.
- Cut the work branch from this one (proposed name `feat/svoyak-pine`). Never commit on `master`. Push the work branch often: the cloud machine is temporary.
- Never post, open a PR or merge without the user's go-ahead, and post only the exact approved text. A merge to `master` deploys to production at once. Each production step needs its own yes.
- Run `yarn lint`, `yarn test:run` and `yarn build` separately and report counts and exit codes.
- Every visible text goes in `src/lib/svoyak-text.ts`, in English and Russian. Components import DTOs only. No inline `style` except for dynamic values. Never put a question, answer or cell type in the public view. Fields added to `GameState` are optional.
- PRs: `enhancement` label, assigned to the user, no milestone. Conventional Commits, no AI attribution anywhere, commits under the user's git identity.
- Replies short and in plain words, answer first, at most one next step. Show designs and longer plans as a visual page. Suggest a handoff at a clean point when the context grows.
- This repository is public: no secrets or personal details in files, commits or PRs.

## Still open
- The test with 3 real phones on production (user), before 2026-12-30, best after PR 1 is live. Not proven until then: several real phones pressing at once, iPhone and Android together.
- Clips plan: on hold, not approved. Creating a storage bucket, on dev or production, needs the user's yes.
- After that: clips and answer links during a game, special cells, supergame, cards. Rehearsal and freeze Dec 30, party Dec 31.
- 14 GitHub security alerts were not examined. Other leftovers are in the ledger.
