# CLAUDE.md

## Project

Real-time quiz game. Next.js 16 (App Router), Prisma v7 with the pg driver adapter, Supabase
(Postgres, Auth, Realtime, Storage). DDD-lite: Domain → Application → Infrastructure → Presentation.

## Commands

```bash
yarn dev                  # Dev server (Turbopack)
yarn build                # Production build (prebuild runs prisma:generate)
yarn lint                 # ESLint (Prettier runs as an ESLint rule); yarn lint:fix to auto-fix
yarn test:run             # Unit tests once: the verdict command, use it for any reported result
yarn test:run src/tests/domain/entities/quiz.test.ts   # One file (or a name pattern)
yarn test                 # Vitest; watch mode in an interactive terminal, not for verdicts
yarn test:e2e             # Playwright (e2e/); also test:e2e:ui and test:e2e:debug
yarn prisma:generate      # Regenerate the client; required after schema changes
yarn prisma:migrate       # Create/apply migrations; prisma:seed and seed:demo seed data
```

## Architecture and layer rules

```
Next.js API route → zod DTO validation → use case/service → domain entity → Prisma repository → Postgres
```

- **Domain** (`src/domain/**`): pure logic: entities, value objects, aggregates, events, repo
  interfaces.
- **Application** (`src/application/**`): use cases orchestrate the domain, return DTOs.
- **Infrastructure** (`src/infrastructure/**`): Prisma repositories, realtime, auth, storage.
- **Presentation** (`src/app/**`, `src/components/**`, `src/hooks/**`): DTOs only.

```
Domain         → imports nothing from application/infrastructure/presentation
Application    → imports from @domain/* only
Infrastructure → imports from @domain/*, @application/* only
Presentation   → imports from @application/dtos/* only (never entities, never Prisma)
```

Five exceptions: `@application/services/factories` is the composition root. It imports
infrastructure to wire the services, and API routes and server-component pages call its
`getServices()`. API routes also import the realtime broadcasters
(`@infrastructure/realtime/broadcast-*`) directly (ADR-024). The svoyak API routes import their
view mappers (`@application/mappers/svoyak-views`), because one loaded game becomes a different
view for the phones, the TV and the remote. API routes, server-component
pages and server actions may import the server-side auth session helpers: the current-user
helper (`@infrastructure/auth/get-current-user`) to read the signed-in user id, and
`@infrastructure/auth/verify-email-link` for the email link's sign-in.
`src/app/providers.tsx` is the browser's composition root and may import
infrastructure.

Owed, not exceptions (ruled 2026-10-15, architecture-check `FINDINGS.md`): the other
presentation files that import infrastructure (realtime in `use-presence.tsx` and
`use-realtime-client.tsx`, auth in the two `(admin)` layout and login pages). Don't add more;
the check doesn't catch them yet.
`@/infrastructure/…` is the same import as `@infrastructure/…`.

DTO-first: a new payload starts as a zod schema in `src/application/dtos/` and a mapper in
`src/application/mappers/` (e.g. `player.dto.ts`, `player-mapper.ts`), then every route and hook
that carries it uses that type. Components import DTOs, never entities. Every array in an input
schema gets a `.max()`: without one, zod reports an issue per bad element and a 4.5 MB body
allocates ~1 GB, even on the patched zod
(`docs/progress/findings/2026-11-11-zod-array-memory.md`).

Path aliases (`tsconfig.json`): `@domain/*`, `@application/*`, `@infrastructure/*`,
`@components/*`, `@hooks/*`, `@lib/*` (`src/lib/*`),
`@utils/*` (`src/lib/utils/*`: configured, resolves to nothing), `@ui/*` (`src/components/ui/*`),
`@/*` (`src/*`).

## Code map

Start from this map, not from a search of the tree. Each flow runs page → component → hook →
API route → service → use case → repository or broadcaster, so a change inside one flow rarely
needs files outside its entry. Search only for what the map doesn't name; when a search finds
something the next session will need, add it here (the user-level `wrap-up` skill does this at
the end of a session). Paths below are under `src/`.

**Host: run a live game**
- Pages: `app/(host)/host/page.tsx` (quiz picker, server component),
  `app/(host)/quiz/[quizId]/page.tsx` → `components/host/host-quiz-dashboard.tsx`,
  `app/(host)/quiz/[quizId]/live/page.tsx` → `components/host/live-game-screen.tsx`, whose phase
  views (lobby, question, round results, final results) are in `components/host/live/`.
- State and actions: `hooks/use-host-quiz-state.ts` reads `api/quiz/[quizId]/state` and has one
  mutation per host action: `api/quiz/start`, then `api/quiz/[quizId]/` `advance`,
  `lock-question`, `timer/reset`, `leaderboard/snapshot`, `finish`, `reset`.
- Players panel: `components/host/player-list-with-status.tsx` (in the dashboard) →
  `hooks/use-host-quiz-players.ts` → `api/quiz/[quizId]/players/status`; kicking and idle
  removal go through its `deletePlayer` to DELETE `api/quiz/[quizId]/player/[playerId]` →
  `remove-player.use-case.ts`, which refuses a player from another quiz. Question timer:
  `components/host/timer-countdown.tsx`.
- Server: `application/services/quiz-service.ts` → use cases `start-quiz`, `advance-question`,
  `reset-quiz-timer`, `snapshot-leaderboard`, `end-quiz`, `reset-quiz`, `get-quiz-state`; the
  lock route calls `lock-question.use-case.ts` directly through `getServices()`. The routes then
  broadcast through `infrastructure/realtime/` `broadcast-quiz-state.ts`,
  `broadcast-round-summary.ts` and `broadcast-leaderboard.ts`.
- Domain: `domain/aggregates/quiz-session-aggregate.ts`, `domain/entities/quiz.ts` (status
  transitions), `domain/value-objects/timer.ts`.

**Player: join, answer, reconnect**
- Join: `app/(player)/join/page.tsx` → `components/player/player-join-form.tsx` → POST
  `api/session/join` (rate-limited by `lib/rate-limit.ts`) → `join-session.use-case.ts` (looks
  the code up; codes are generated at quiz creation by `lib/join-code.ts`), then
  `player-service.ts` adds the player through `add-player.use-case.ts`: the quiz must exist, and
  the name must not match (case-insensitive) a non-removed player's in that quiz, a check in the
  use case with no database constraint behind it. The response's `players` list comes from
  `list-quiz-players.use-case.ts` and `player-mapper.ts` and gives every joiner the `id` of each
  non-removed player, the only thing the play and answer routes check. The form first asks
  `svoyakJoinPath` (`lib/svoyak-code.ts`): a four-character code goes on to `/svoyak` with the name.
  `api/player/add` has no UI caller; the k6 scripts in `tests/load/` and the route test below use it.
- Input caps (issue 157): the name (40) and the answer (200), both trimmed, are
  `PlayerNameSchema` and `PlayerAnswerSchema` in `application/dtos/player.dto.ts`, used by
  `api/session/join`, `api/player/add` and `api/player/answer`; the numbers are in the zod-free
  `application/dtos/player-input-limits.ts`, which the join form and answer field import for
  `maxLength`. Route tests: `tests/app/api/player-input-routes.test.ts`.
- Play: `app/(player)/play/[quizId]/[playerId]/page.tsx` →
  `components/player/player-session-screen.tsx` → `hooks/use-player-session.ts` (reads
  `api/quiz/[quizId]/player/[playerId]`; answers go to POST `api/player/answer` →
  `answer-service.ts` → `submit-answer.use-case.ts`, and the route sends the answer ack through
  `broadcast-player-events.ts` and the leaderboard through `broadcast-leaderboard.ts`), plus
  `use-round-summary-listener.ts` and `use-countdown-timer.ts`.
- Reconnect: `hooks/use-reconnection.ts` → POST `api/quiz/[quizId]/player/[playerId]/sync`;
  banner `components/player/connection-status-banner.tsx`.

**Presence (connection status)**: most of these files are listed under "Capable-tier files".
- Client: `app/providers.tsx` wires `infrastructure/realtime/presence-tracker.ts` into
  `hooks/use-presence.tsx` (heartbeat timing in `lib/presence-heartbeat-controller.ts`), which
  POSTs `api/quiz/[quizId]/player/[playerId]/presence` → `playerService.updatePresence`.
- Status: `application/services/presence-monitor.ts` → `get-player-connection-status.use-case.ts`,
  `domain/value-objects/connection-status.ts`.

**Scoring**
- Whether an answer is correct: `validateAnswer` in `domain/entities/question.ts` (trimmed,
  case-insensitive match against `correctAnswers`).
- Rules: `domain/value-objects/scoring-strategy.ts` and `score.ts`; leaderboard type
  `domain/types/leaderboard-score.ts`; snapshots `prisma-leaderboard-snapshot.repository.ts`.
- Config UI `components/admin/scoring-settings.tsx` (inside the create and edit quiz dialogs);
  client-side previews `lib/scoring-preview.ts`, `lib/scoring-client.ts`; player badge
  `components/player/scoring-info-badge.tsx`.

**Svoyak («Своя игра» with a phone buzzer)**: a mode of its own, with its own tables. A change to
what it shares with the quiz affects both: sign-in and `proxy.ts`, `lib/join-code.ts`,
`lib/rate-limit.ts`, the player name rules (`player.dto.ts`, `player-input-limits.ts`) and the
browser and server Realtime clients. Spec and plan:
`docs/progress/plans/2026-12-24-svoyak-mode-design.md` and `…-svoyak-buzzer-plan.md`. Approved look
("pine"), a clickable page: `docs/progress/plans/assets/2026-12-25-svoyak-pine.html`.
- Host pages: `app/(host)/host/svoyak/page.tsx` → `components/svoyak/games-screen.tsx` (packs and
  games); `packs/[packId]` (`new` for an unsaved one) → `pack-editor.tsx` (`pack-round-grid.tsx`,
  `pack-cell-form.tsx`, `pack-paste.tsx`; its changes are the pure functions of
  `lib/svoyak-pack-edit.ts`); under
  `[gameId]/`, `tv` → `tv-screen.tsx` and `remote` → `remote-screen.tsx`, both on
  `hooks/use-svoyak-host.ts`. The TV's phases are `tv-lobby`, `tv-board`, `tv-question` and
  `tv-ranking.tsx`; `hooks/use-svoyak-show.ts` plays what happens between two states (compared in
  `use-svoyak-changes.ts`, which the phone uses too): named by
  `lib/svoyak-moment.ts`, remembered by `svoyak-show.ts` (the winner's colour), moved by
  `svoyak-motion.ts` (finds parts by `data-m`), heard through `svoyak-sound.ts`. Only users in `SVOYAK_HOST_IDS` may host
  and see the link to it on `/host` (unset: nobody); everyone else gets "not found".
- Look: the colours are in `app/globals.css`, set by `data-theme` on a screen's `main`: `pine` (TV,
  phones, join, remote) and `pine-light` (games list, pack editor). Keys, fields, the error box and a
  player's dot are in `key-button.tsx`. On dark pine red is a background, never text.
- Phone: `app/(player)/svoyak/page.tsx` (join) and `svoyak/[gameId]/page.tsx` →
  `phone-screen.tsx` (its look: `phone-face.tsx`) → `hooks/use-svoyak-public.ts` (broadcast plus
  polling) and `use-svoyak-buzzer.ts` (reaction time and early presses: `lib/svoyak-buzzer-clock.ts`;
  its words: `svoyak-phone-message.ts`). The seat's
  secret token is kept by `lib/svoyak-seat-store.ts`.
- Packs: the editor saves the whole pack as JSON, read by `readPack` in
  `application/dtos/svoyak-pack.dto.ts` in the browser and again on the server
  (`svoyak-pack-service.ts`). A pasted pack goes into the editor first, and `withKeptExtras` decides
  which "checked" ticks and clips stay. `question-text.tsx` sizes a question for the TV and for the editor's
  preview of it (`pack-tv-preview.tsx`). What stops a pack from being
  played is `packProblems` in `domain/svoyak/pack.ts`; a cell type that becomes playable is removed
  from there and added to the prompt (`lib/svoyak-prompt.ts`), which asks only for what can be played.
  A game copies its pack at Start.
- Clips (sound, video, picture; ADR-031): `api/svoyak/packs/[packId]/clips/**` → `svoyak-clip-service.ts` →
  `supabase-clip-storage.ts` (bucket `svoyak-clips`). The browser sends the file straight to storage, and it
  counts only after `ready` checked it. Rules: `domain/svoyak/clip.ts`. In the editor: `pack-clip-box.tsx`
  (a cell's clip and the choice of a file) and `pack-clip-list.tsx` on `hooks/use-pack-clips.ts` (one upload at
  a time, through `lib/svoyak-clip-upload.ts`), `clip-trim.tsx` with `lib/svoyak-clip-trim.ts`, and
  `clip-player.tsx`, which the TV uses too. Check on dev:
  `yarn svoyak:check-clips` (the bucket only) and `e2e/svoyak-pack-editor.spec.ts` (the whole way).
- A clip in a game: `question.clip` in `state.ts` says which start plays. A new `startId`
  means "from the start"; the TV reports it with `clipStarted`, which opens the buzzer. Undo skips the clip
  actions (`WITHOUT_UNDO` in `svoyak-service.ts`). The TV and remote routes get the round's files from
  `svoyakClipService.ofRound`, never with a file's name: it can give the answer away. On the TV,
  `tv-clip.tsx` is one layer over all slides, so a press doesn't restart it; when it plays is `shouldPlay` in
  `lib/svoyak-tv-clip.ts`. `hooks/use-svoyak-tv-clips.ts` reports the start, remembers how far each start played,
  pauses a clip that was open when the TV was loaded, and loads the round ahead (`lib/svoyak-clip-files.ts`).
  The remote's keys are `ClipKeys` in `remote-screen.tsx`.
- A link on the right answer: `shownLink` in `lib/svoyak-answer-link.ts` makes a YouTube player, a picture or an
  "Open" button of it, and `answer-link.tsx` shows it on the TV (`TvLink` in `tv-clip.tsx`) and in the editor
  (`pack-link-box.tsx`). `linkOf` in `svoyak-views.ts` gives it to the TV only once the answer is revealed, and
  not when the answer has a clip; the remote only learns that there is one.
- Seats: the remote's `seat-editor.tsx` → PATCH `games/[gameId]/seats/[seatId]` (host; the phone's own
  check is `seat/[seatId]`). A late guest's score stays on its seat until an action saves it: read
  scores through `withStartScores`.
- Server: `api/svoyak/**` (shared checks in `request.ts`, errors in `error-response.ts`) →
  `application/services/svoyak-service.ts` → `prisma-svoyak.repository.ts`, broadcasts through
  `broadcast-svoyak.ts`. The rules are the pure `reduce` in `domain/svoyak/state.ts`; who wins a
  press is `domain/svoyak/buzzer.ts`. Every save raises `version`, and an action based on an older
  one is refused, except `setScore`, `setChooser`, `removeSeat`, `setTvLanguage` and
  `setSlowLastWinner`, which apply to the newest state. A field added to `GameState` is missing in saved
  games: make it optional and handle that (ADR-030).
- Special cells: `PLAYABLE_TYPES` in `domain/svoyak/pack.ts` lists the ones that can be played. Opening one sets
  `special` and `intro` on `state.question`; the screens learn the kind from there, never from the pack.
  `showQuestion` ends the surprise and starts the clip. On screen: `SpecialSlide` in `tv-question.tsx`,
  `special-icon.tsx`, `GiftKeys`, `GiveKeys` and `ScoreKeys` in `remote-screen.tsx`, `pack-type-box.tsx` in the editor.
  A `cat` question has `answerer` instead of a `winner` (a winner would pause its clip). A `melt` price is
  fixed at each press; between presses the screens count it down in `hooks/use-melted-price.ts` (`lib/svoyak-leak.ts`). A round's
  `noMinus` is `isNoMinus` in `state.ts`; a wrong answer there changes no score, so `svoyak-moment.ts` tells it
  from who may still press. A right answer to `swap` or `flip` is `judge` (the price) or `changeScores` (somebody's
  score, from `targetsOf`); `question.changed` then holds every score it changed, and there is no gain to show.
- Everyone Writes (`all`; server only so far, so it is not in `PLAYABLE_TYPES` of `pack.ts` and still stops a pack): the
  host's `openWriting`, `closeWriting` and `confirmWriting` in `state.ts`. Phones save their text through
  `games/[gameId]/seat/[seatId]/answer` into `svoyak_entries`, never into the game's state; `saveAnswer` in the
  repository refuses it once a close is saved. The confirmed answers are `question.written`.
- Random surprises: `start` draws them for all rounds into `state.surprises`, and `openCell` asks there before the
  pack. No view holds that field, only how many a round has. Both round rules reach the screens through `roundRules`
  in `svoyak-text.ts`. `packWarnings` in `pack.ts` is advice in the editor (`pack-warnings.tsx`) and never stops a game.
- Warm-up: a question whose `cell` is null, opened from the lobby. Ask `isBeforeStart`, not
  `phase === 'lobby'`, whether the game has started.
- Views: `application/mappers/svoyak-views.ts` decides what each screen may know. The public view is
  broadcast to everybody, so it never holds a question, an answer or a cell's type.
- Every visible text is in `lib/svoyak-text.ts`, English and Russian; errors carry a code that
  chooses the text.
- Places in the ranking, the random cell, reading a typed score and writing one out (`−300`, `+100`):
  `lib/svoyak-board.ts`.
- A whole game in a browser (TV, remote, three phones), and one with clips: `e2e/svoyak-game.spec.ts`. The unit tests don't
  cover the two hooks that play the show and tell a phone its points; this spec does.
- Timing with 12 scripted phones: `yarn svoyak:buzz-test` (`tests/load/README.md`), numbers in
  `docs/progress/findings/2026-12-24-svoyak-buzzer-timing.md`.

**Admin**
- Quizzes: `app/(admin)/admin/quizzes/page.tsx` → `components/admin/quiz-list.tsx` and the
  `create-`, `edit-`, `delete-quiz-dialog.tsx` → `api/admin/quizzes/**` → quiz CRUD use cases.
  Ownership: each route reads the user with `infrastructure/auth/get-current-user.ts` (401 when
  none), lists through `list-quizzes-by-owner.use-case.ts` and runs
  `assert-quiz-owner.use-case.ts` (404, same as missing) before acting; list items are built by
  `application/mappers/quiz-list-item-mapper.ts`. Spec:
  `docs/progress/plans/2026-11-10-quiz-owner-design.md`. Caps (issue 167): 100 quizzes per host
  and 100 questions per quiz in `domain/value-objects/host-limits.ts`, checked in the create
  use cases; their "Limit reached:" message is a 400. Option and answer strings are capped in
  `application/dtos/question-admin.dto.ts`.
- Questions: `app/(admin)/admin/quizzes/[quizId]/page.tsx` → `question-list.tsx` and the
  `*-question-dialog.tsx` files → `api/admin/quizzes/[quizId]/questions/**` (including
  `reorder`, which no UI calls yet) → the `create-`, `update-`, `delete-`, `reorder-` and
  `list-quiz-questions` use cases. Each handler runs the quiz owner guard first; the question use
  cases go through `loadQuizQuestion` (`get-quiz-question.use-case.ts`), so a question from
  another quiz is "not found" like a missing one. Across quizzes, `app/(admin)/admin/questions` →
  `all-questions-view.tsx` → `api/admin/questions` (only the user's quizzes, from `listByOwner`).
- Media: `app/(admin)/admin/media` → `media-library.tsx` and the question dialogs (through
  `image-upload.tsx`, which resizes with `lib/image-utils.ts`) → `hooks/use-quiz-media.ts` →
  owner-checked routes (issue 128, spec
  `docs/progress/plans/2026-11-11-quiz-media-owner-design.md`): `api/admin/quizzes/[quizId]/media`
  (upload), `…/media/[fileName]` (delete) and `api/admin/media` (list) → use cases in
  `application/use-cases/quiz-media/` → `infrastructure/storage/supabase-media-storage.ts`
  (service role). Rules (image bytes, file names, per-host cap) are in
  `domain/value-objects/media-file.ts`; deleting a quiz also deletes its media folder. Guide:
  `docs/guides/MEDIA-UPLOADS.md`; non-owner check on dev: `tests/security/media-non-owner-check.ts`.
  Tests: the four media use cases share one file, `tests/application/use-cases/quiz-media.use-case.test.ts`;
  routes `tests/app/api/admin-media-routes.test.ts`; e2e `e2e/admin-media.spec.ts` (repo root).
- Audit: `app/(admin)/admin/audit` → `audit-log-table.tsx` → `api/admin/audit` →
  `application/use-cases/audit/` → `findForOwner` in `prisma-audit-log.repository.ts`, which
  filters through the quiz relation, so logs with no quiz never show.
- Auth: `proxy.ts` guards `/admin`, `/api/admin`, `/host/**` and `/quiz/**`: any user with a
  confirmed email may host, in a session signed in by the emailed code or link (`getHostUser` in
  `infrastructure/auth/confirmed-user.ts`, also used by `getCurrentUserId`, so an unconfirmed
  user or a password session is signed out everywhere); no allowlist since issue 129.
  Sign-in is email only: `app/(admin)/login/page.tsx` (Supabase calls) →
  `components/auth/sign-in-form.tsx` (email and Turnstile, then the code); the email's link
  opens `app/auth/confirm/` (GET renders a Continue button; `actions.ts` verifies through
  `infrastructure/auth/verify-email-link.ts`). Error copy in `lib/sign-in-errors.ts`; every
  redirect taken from a query parameter or the link's `next` goes through
  `lib/safe-redirect.ts`. The admin header's email and Logout are browser-side in
  `app/(admin)/admin/layout.tsx` (display only, not a check). Sign-in and Logout leave through
  `lib/full-page-navigation.ts`, never `router.push` (a prefetched redirect to `/login` kept a
  new host on the sign-in page in production). Spec:
  `docs/progress/plans/2026-11-14-host-signup-design.md`; per-project Supabase, Resend,
  Turnstile and Vercel settings and the email templates: `docs/guides/AUTH.md`. `/join`, `/play/**` and
  `/api/quiz/**` stay outside it. The host
  actions under `api/quiz/**` check the user and the quiz owner inside each route
  (`getCurrentUserId`, then `assertQuizOwner`: 401 / 404); the kick DELETE does, the player
  GET on the same path doesn't. The host pages check again: `/host` lists `listQuizzesByOwner`,
  and the dashboard and live pages call `notFound()` for someone else's quiz. Tests:
  `tests/app/api/host-quiz-routes.test.ts` (every host route: owner, other host, no session),
  `tests/app/host-pages.test.ts` (calls the page functions directly), and `tests/proxy.test.ts`,
  whose matcher cases ask Next's `unstable_doesMiddlewareMatch`.

**Cross-cutting**
- The functions run in Dublin (`regions` in `vercel.json`), next to the database in `eu-west-1`.
- Production URL `https://bobrquiz.com` in `lib/site-url.ts` (metadata, robots, sitemap; the
  `vercel.app` names redirect to it).
- Composition root `application/services/factories.ts` (`getServices()`); `questionService` and
  `auditService` are object literals there, with no service file of their own; env checks
  `lib/env-validation.ts`, run by the root `app/layout.tsx`, so a variable marked required
  fails `yarn build` wherever it is unset, CI included (CI's build env in
  `.github/workflows/ci.yml` sets placeholders for the Supabase ones); Prisma pool size
  `infrastructure/database/prisma/pool-size.ts`; seeds
  `infrastructure/database/prisma/seed*.ts` (owner from `SEED_QUIZ_OWNER_ID`); migrations in
  `infrastructure/database/prisma/migrations/`; one-off owner backfill
  `assign-quiz-owner.ts` (`yarn quiz:assign-owner`).
- Keepalive: the daily Vercel cron in `vercel.json` → `api/cron/keepalive` →
  `ping-database.use-case.ts` → `prisma-database-health.repository.ts`. Production Supabase is on
  the Free plan and pauses after a quiet week without it (ADR-026); `Quiz-game-dev` has no
  keepalive and may need restoring before local work.
- Unit tests mirror `src/` under `src/tests/` (`proxy.test.ts` at its root); Playwright specs in
  `e2e/`, page objects in `e2e/pages/`, helpers in `e2e/support/`; load tests in `tests/load/`
  and the dev-only storage check in `tests/security/` (repo root, not `src/`). e2e signs in once in `e2e/auth.setup.ts` as `TEST_ADMIN_EMAIL` (the
  main admin account) and every spec reuses that session, except `e2e/signed-out.spec.ts`
  (host-page redirects, a player joining and answering with no session); quizzes come from
  `e2e/support/quiz-fixtures.ts`, players join through `e2e/support/player-join.ts`, and stale
  quizzes and sign-up users (with their quizzes) are removed by `e2e/stale-quizzes.cleanup.ts`.
  No spec sends email: hosts sign in with `generateLink` (service-role key) through
  `e2e/support/email-sign-in.ts`. The k6 load tests start and advance
  quizzes as the owner through `HOST_COOKIE` (`tests/load/config.js`, README "Host session").

## Prisma v7 setup (non-standard)

1. Schema: `src/infrastructure/database/prisma/schema.prisma`.
2. The client is generated into `./generated/client` (git-ignored); import it through
   `@infrastructure/database/prisma/generated-client`, never `@prisma/client`.
3. The client needs the driver adapter:
   ```typescript
   import { PrismaPg } from '@prisma/adapter-pg';
   import { PrismaClient } from './generated-client';
   const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
   const prisma = new PrismaClient({ adapter });
   ```
4. Run `yarn prisma:generate` after every schema change.
5. CLI commands that reach a database (`migrate status`, `migrate deploy`, `db execute`) get the
   URL from `prisma.config.ts` (`DIRECT_URL`, else `DATABASE_URL`), which loads only `.env`.
   This repo keeps its dev values in `.env.local`, so export both variables in the shell first.
   `db execute` takes no `--schema` flag in Prisma 7 (it fails); `migrate` commands still need
   it (seen 2026-11-10, Prisma 7.10.1).
6. No `psql` or Docker here. For a read-only query, run a `.ts` script with
   `node --env-file=.env.local node_modules/.bin/tsx <script>`; a script outside the repo must
   import `@prisma/adapter-pg` and the generated client by absolute path, or they don't resolve
   (seen 2026-11-10). For a raw query, including the `storage` schema (`pg_policies`,
   `storage.objects`), a `.mts` script that imports `<repo>/node_modules/pg/lib/index.js` by
   absolute path, wraps the query in `BEGIN READ ONLY`, and runs with
   `node --env-file=.env.local <script>` works without Prisma (seen 2026-11-12, dev).

## Testing

Every feature needs:

| What | Where |
|---|---|
| Entity behavior, invariants | `src/tests/domain/{entities,value-objects,aggregates,events}/` |
| Use case success, not-found and invalid-state paths | `src/tests/application/use-cases/` |
| Repository CRUD and edge cases | `src/tests/infrastructure/repositories/` |
| Services, mappers, DTO schemas, hooks, lib, API routes, components | `src/tests/{application/services,application/mappers,application/dtos,hooks,lib,app/api,components}/` |
| Cross-layer flows | `src/tests/integration/` |
| User flows (Playwright) | `e2e/` |

- Domain tests: no mocks; a factory helper `makeEntity = () => new Entity(...)` at the top.
- Use case tests: mock repositories with `vi.fn()`, reset mocks in `beforeEach`; assert
  the exact not-found message, because the API layer maps it to 404.
- Repository tests mock the Prisma client: `vi.hoisted(() => ({ … vi.fn() }))` plus
  `vi.mock('@infrastructure/database/prisma/client', …)`, mocks reset in `beforeEach`
  (see `prisma-player-repository.test.ts`).
- No `.skip` left behind. CI gates on `yarn lint`, the unit tests and `yarn build`, except on a
  change that touches only Markdown files or `docs/`, where it doesn't run (`paths-ignore` in
  `.github/workflows/ci.yml`). CI doesn't run e2e: for a UI or flow change, run `yarn test:e2e`
  locally.
- On a PR, CI runs only when its base is `master` (it also runs on each push to `master`). A stacked PR
  moves to `master` by itself when the PR under it merges, but that starts no run: close and reopen it,
  then wait for CI before merging (seen 2026-12-26).

## Key patterns

API routes: `await params` first, validate with zod, call a service, map errors.

```typescript
type RouteContext = { params: Promise<{ quizId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const { quizId } = await params;
    // Parse the raw body, then add params; never spread the body first (a JSON string spreads
    // into one key per character before zod runs)
    const input = BodySchema.parse(await request.json());
    return NextResponse.json(await getServices().quizService.doSomething({ ...input, quizId }));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    const status = /not found/i.test(message) ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
```

Use cases are classes that throw (no Result objects); the message must contain "not found"
for a 404:

```typescript
export class DoSomethingUseCase {
  constructor(private readonly quizRepo: IQuizRepository) {}
  async execute(quizId: string): Promise<string> {
    const quiz = await this.quizRepo.findById(quizId);
    if (!quiz) throw new Error(`Quiz with ID ${quizId} not found.`);
    quiz.doSomething(); // throws on invalid state
    await this.quizRepo.save(quiz);
    return quiz.id;
  }
}
```

Entities: public properties, synchronous methods, status enums (`QuizStatus`); bad transitions
throw.

Realtime names: channel `quiz:{quizId}` (all in a quiz) and `player:{quizId}:{playerId}` (one
player). Events include `state:update` (full state), `answer:ack`, `player:update`,
`question:locked`, `leaderboard:update`. Adapters live in `src/infrastructure/realtime/`.

TanStack Query hooks: the key is a const tuple factory (`hostQuizQueryKey(quizId)`); queries use
`staleTime: 5_000` and `refetchInterval: 5_000`; fetch errors parse
`(await response.json().catch(() => ({}))) as { error?: string }` and throw
`new Error(error ?? 'Unable to load …')`.

Repositories: `save()` upserts in the player and question repositories (new repositories follow
that); the quiz aggregate uses separate `create`/`update`. Batches go through `$transaction`;
nullable columns default with `??` (`record.score ?? 0`), never `undefined`.

Types: no `any`; use domain or DTO types, or `unknown` plus a type guard when a type truly can't
be known.

Styling: build class names with `cn()` imported from `@/lib/utils` (`src/lib/utils.ts`) and
compose UI from the shadcn primitives in `src/components/ui` (`components.json`). Add one with
`npx shadcn@latest add <component>` (no yarn script covers it). No inline `style` props except for
dynamic values (e.g. a computed width); theme tokens live in `src/app/globals.css`.

Long form: `docs/guides/PATTERNS.md`.

## Capable-tier files

Realtime subscriptions, presence, timers and provider wiring. Every fix for presence heartbeats,
the presence provider's channel reuse, the host's leaderboard subscription and the broadcast
listener leak (#58, #59, #60, #63) touched at least one of them. The list is `capableTier` in
`.claude/workflow.json`; the workflow says how those paths are routed. This repo has no agents
of its own; the user-level ones apply.

## Records

Specs and plans go to `docs/progress/plans/`, not `docs/superpowers/` (`specs` and `plans` in
`.claude/workflow.json`). The table of artifacts, plan shape and status lines are in
`docs/progress/plans/README.md`. When a PR merges, add its line to the "Work index" in
`docs/progress/PROGRESS.md`; add an ADR to `docs/DECISION-LOG.md` only for a decision that
outlives the work. Process follows the profile in `.claude/workflow.json`, injected at session
start (`# Workflow: …`); it is not repeated here.

## Common pitfalls

1. Crossing layer boundaries (entities or Prisma types in components): run `/architecture-check`.
2. Storage writes go only through owner-checked routes (ADR-028): `quiz-media` keeps
   just its public read policy, and `svoyak-clips` has none: a browser writes there only to an address from
   the server (ADR-031). Never add an INSERT, UPDATE or DELETE policy for `authenticated`;
   with sign-ups open, any account could write into any quiz's folder. The `pg_policies` query in
   `docs/guides/MEDIA-UPLOADS.md` is the full check; `yarn media:check-non-owner` probes upload,
   overwrite, move and delete as a non-owner on dev. Sign-ups are on in both projects (production
   since 2026-11-15, issue 129).
3. `yarn test:e2e` against a dev server with the default pool (2) or join limit (10/min) fails
   under load or on repeated runs within a minute (a pass on retry fails the run too): set
   `DATABASE_POOL_MAX=10` and `SESSION_JOIN_RATE_LIMIT=100` for local dev (`e2e/README.md`). A dev
   server in a git worktree needs its own `node_modules`, not a symlink (Turbopack rejects it).
   Playwright reuses whatever already listens on port 3000, another project's dev server
   included (`BASE_URL` is fixed in `e2e/support/paths.ts`): check the port is free first (seen
   2026-11-14, the setup failed on another app's 404 page).
4. A dev server can keep serving an old `globals.css`, also after a restart: new classes work but new
   variables are missing. Stop it, move `.next/dev` away and start it again (seen 2026-12-25).
5. Inside Next, a GET `fetch` without a `signal` returns one of two copies of the response, and
   `await reader.cancel()` on it never ends. To read only the start of a body, pass a `signal` and abort it.
   A script outside Next doesn't show this (seen 2026-12-25, clip check).

## Debugging order

Find the layer first: API 500 (application/infrastructure), stale UI (realtime or TanStack Query),
401 or redirect loops (`src/proxy.ts`), constraint errors (schema).

1. `mcp__supabase__query_logs` for the `postgres` service: DB errors.
2. `mcp__supabase__query_logs` for `auth` or `realtime`: auth and channel errors.
3. `mcp__supabase__execute_sql(query: 'SELECT * FROM "Quiz" ORDER BY "createdAt" DESC LIMIT 5')`;
   `mcp__supabase__get_advisors(type: 'security')` for RLS after schema changes.
4. `mcp__plugin_playwright_playwright__browser_navigate` to `http://localhost:3000`, then
   `mcp__plugin_playwright_playwright__browser_snapshot`.

- API route: check the chain zod validation → `getServices()` → use case → `/not found/i` → 404.
- Realtime: the channel name must match between publisher and subscriber, and a mutation must
  invalidate its query. Channel setup is in `src/infrastructure/realtime/`.
- Schema: `yarn prisma:generate` was run; repository mappers handle new fields.
- Tests: stale mocks (reset in `beforeEach`), mock return shapes match what the code under test
  expects.
- MCP: `supabase` is in `.mcp.json` (authenticate with `/mcp`); playwright, github: user plugins.
  The user-level `plugin:supabase:supabase` is not scoped to this project; use the project entry.

## Working rules

- The default branch is `master`: branch with `git switch -c <name> --no-track origin/master`.
- Product questions: `docs/plan.md` (roadmap), `docs/ARCHITECTURE.md`, `docs/mockups/` (UX).
- Shared Claude settings live in `.claude/settings.json` and the workflow profile and facts in
  `.claude/workflow.json`; per-machine overrides go in `.claude/settings.local.json` and
  `.claude/workflow.local.json`, which are git-ignored.
- A merge to `master` deploys to Vercel Production at once (Git integration). Work whose
  rollout needs production settings first (Supabase, env vars) has them in place before the
  merge (seen 2026-11-14, PR 171 went live ahead of its Supabase settings).
- The Vercel CLI link (`.vercel/`, git-ignored) exists only in the main checkout, so run `vercel`
  commands such as `vercel env ls production` from there, not from a worktree (seen 2026-11-12).
