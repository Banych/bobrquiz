# Svoyak step 1 (buzzer, board, judging) Implementation Plan

Status: In progress

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`)
> syntax for tracking.

**Goal:** A round of «Своя игра» is played on a TV, a remote and real phones, and the buzzer's
speed is measured on production.

**Architecture:** The game is one JSON state per game, changed only by a pure domain function and
saved with a rising version. Presses are separate rows, so 12 phones never rewrite shared data;
the winner is then written into the state by a conditional update. Phones, TV and remote each
read their own view; a broadcast carries the public view, and polling repairs whatever it missed.

**Tech Stack:** Next.js 16.4 App Router, Prisma 7 (pg adapter), Supabase Realtime over HTTP
(`channel.httpSend`), TanStack Query, zod 4, Vitest.

**Spec:** `docs/progress/plans/2026-12-24-svoyak-mode-design.md`

## Scope: this plan and the ones after it

This plan is steps 1 and 2 of the spec's "Order of work", as two PRs. Later steps get their own short
plans after the phone test, because its result can change them. Their rules are already in the spec.

**Updated 2026-12-24**, after Tasks 1–4 were built and reviewed: Vlad added cells, round rules, player cards
and Russian, and dropped Аукцион and Без риска. Tasks 5–9 changed and Task 10 is new. Tasks 1–4 are
kept as they were built; where they differ from Task 5, Task 5 wins.

| PR | Tasks | Target | Vlad's part |
|---|---|---|---|
| A: buzzer on a test board | 1–4 done, 5–7 | Dec 25 | OK after each task; OK for the production migration, `SVOYAK_HOST_IDS` in Vercel, the merge |
| Phone test | | Dec 26 | 3–5 real phones, about 20 minutes |
| B: paste a pack, fix things during a game | 8–10 | Dec 26 | The merge; then the questions can be written |
| Visual design pass (no plan; design skills) | | Dec 27 | Choose the look |
| C1: editor grid, checked ticks (split from C on 2026-12-25) | done, PR #190 | Dec 25 | The merge |
| C2: upload, trim and preview clips | own plan | Dec 27 | OK for the storage bucket; upload the clips |
| C3: clips and answer links during a game | own plan | Dec 27 | After the look is chosen: both change the TV |
| D: special cells (with `swap` and `flip`, added after Task 5), No Minus, Random Surprises | own plan | Dec 28 | |
| E: Everyone Writes, supergame, final table | own plan | Dec 28 | |
| F: player cards | own plan | Dec 29 | |
| Pictures, if wanted | none | Dec 29 | Say where and how |
| Rehearsal, fixes, menu link | none | Dec 30 | Host it; freeze afterwards |

Tasks 1–4 took about 20 minutes to build, so building is not the tight part: the approvals, the phone
test, the look, the pack and the rehearsal are. Dec 28 has two PRs and no spare day follows it, so anything
that slips lands on Dec 29.

Both PRs exceed the ship profile's ~10 files. Splitting further would leave parts that
cannot be tried on a phone, so the split is by what can be played.

## Global Constraints

- The current quiz's code, tables and behaviour stay unchanged. Shared files touched: `schema.prisma`,
  `factories.ts`, `proxy.ts`, `join-code.ts`, `.env.example`, `CLAUDE.md`, and one branch in
  `player-join-form.tsx` (Task 10).
- Every text of this mode comes from `src/lib/svoyak-text.ts`, in English and Russian. No component, page or hook
  of this mode holds a visible string of its own. Pack content is shown as written.
- Errors that reach a person carry a code; the dictionary turns it into text.
- The winner is the best reaction among presses that arrive within **400 ms** of the first
  (`PRESS_WINDOW_MS`, one constant). A press arriving after that never wins.
- Reaction times are clamped to at least **80 ms** and at most the time the buzzer has been open.
- An early press blocks that phone for **2 s**; its reaction clock is not reset by the block.
- At most **30** seats a game; seat names use `PlayerNameSchema` (40 characters, trimmed).
- Phones poll every **1 s** while a question is open, otherwise every **3 s**; TV and remote every 2 s.
- The TV and phones never receive an unopened question, a cell's type, or an unrevealed answer.
- No database connection is held while waiting for the press window (the pool holds 2).
- Every array in an input schema has a `.max()`. No `any`. Layer rules as in `CLAUDE.md`.
- `prisma migrate deploy` against production runs only when Vlad asks for that step.
- Production-bound commits wait for Vlad: PR text is drafted and shown first; no AI attribution.

## Review Focus

1. The function waiting for the press window dies: the next poll must still name the winner (Task 3).
2. A phone reloads or wakes mid-question: same seat, same score, may still press (Task 6).
3. The host double-taps "Correct": points are added once (Task 3).
4. An old poll answer arrives after a newer broadcast: the screen must not jump back (Task 6).
5. Two people join with the same name in the same second: one gets a clear refusal (Task 3).

## Files

| File | Responsibility |
|---|---|
| `src/domain/svoyak/pack.ts` | Pack content types, `packProblems` |
| `src/domain/svoyak/state.ts` | State and action types, `initialState`, `reduce` |
| `src/domain/svoyak/buzzer.ts` | `PRESS_WINDOW_MS`, `clampReaction`, `pickWinner` |
| `src/domain/repositories/svoyak-repository.ts` | `ISvoyakRepository` |
| `src/infrastructure/repositories/prisma-svoyak.repository.ts` | Its Prisma version |
| `src/application/dtos/svoyak.dto.ts` | zod schemas for requests, pack import and the views |
| `src/application/mappers/svoyak-views.ts` | `toPublicView`, `toTvView`, `toRemoteView` |
| `src/application/services/svoyak-service.ts` | Every operation the routes call |
| `src/infrastructure/realtime/broadcast-svoyak.ts` | HTTP broadcast |
| `src/app/api/svoyak/**` | Routes |
| `src/hooks/use-svoyak-*.ts`, `src/lib/svoyak-buzzer-clock.ts` | Client state and the phone's timing |
| `src/lib/svoyak-text.ts` | Every text of this mode, EN and RU |
| `src/components/svoyak/**`, pages | Screens |
| `tests/load/svoyak-buzz.ts` | 12 scripted phones |

Tests mirror these paths under `src/tests/`.

---

## PR A: the buzzer on a test board

Branch `feat/svoyak-buzzer`, cut from `origin/master` after the docs branch is merged, or from the
docs branch if it is not.

### Task 1: Tables (done)

All tables of the whole mode, so production needs one migration.

**Files:** Modify `src/infrastructure/database/prisma/schema.prisma`; create
`migrations/<timestamp>_add_svoyak_tables/migration.sql`.

**Interfaces, produces:**

```prisma
model SvoyakPack {
  id        String       @id @default(cuid())
  ownerId   String       @db.Uuid
  title     String
  content   Json
  createdAt DateTime     @default(now())
  updatedAt DateTime     @updatedAt
  clips     SvoyakClip[]
  games     SvoyakGame[]
  @@index([ownerId])
  @@map("svoyak_packs")
}
model SvoyakClip {
  id           String     @id @default(cuid())
  packId       String
  path         String     @unique
  contentType  String
  bytes        Int
  originalName String
  ready        Boolean    @default(false)
  createdAt    DateTime   @default(now())
  pack         SvoyakPack @relation(fields: [packId], references: [id], onDelete: Cascade)
  @@index([packId])
  @@map("svoyak_clips")
}
model SvoyakGame {
  id        String          @id @default(cuid())
  packId    String?
  ownerId   String          @db.Uuid
  joinCode  String          @unique
  content   Json
  state     Json
  version   Int             @default(0)
  createdAt DateTime        @default(now())
  updatedAt DateTime        @updatedAt
  pack      SvoyakPack?     @relation(fields: [packId], references: [id], onDelete: SetNull)
  seats     SvoyakSeat[]
  presses   SvoyakPress[]
  history   SvoyakHistory[]
  entries   SvoyakEntry[]
  @@index([ownerId])
  @@map("svoyak_games")
}
model SvoyakHistory {
  id      String     @id @default(cuid())
  gameId  String
  version Int
  state   Json
  game    SvoyakGame @relation(fields: [gameId], references: [id], onDelete: Cascade)
  @@unique([gameId, version])
  @@map("svoyak_history")
}
model SvoyakSeat {
  id        String        @id @default(cuid())
  gameId    String
  name      String
  nameKey   String
  tokenHash String
  moveOpen  Boolean       @default(false)
  testedAt  DateTime?
  joinedAt  DateTime      @default(now())
  game      SvoyakGame    @relation(fields: [gameId], references: [id], onDelete: Cascade)
  presses   SvoyakPress[]
  entries   SvoyakEntry[]
  @@unique([gameId, nameKey])
  @@map("svoyak_seats")
}
model SvoyakPress {
  id         String     @id @default(cuid())
  gameId     String
  seatId     String
  openingId  String
  reactionMs Int
  arrivedAt  DateTime   @default(dbgenerated("clock_timestamp()")) @db.Timestamptz(3)
  game       SvoyakGame @relation(fields: [gameId], references: [id], onDelete: Cascade)
  seat       SvoyakSeat @relation(fields: [seatId], references: [id], onDelete: Cascade)
  @@unique([openingId, seatId])
  @@index([gameId])
  @@map("svoyak_presses")
}
model SvoyakEntry {
  id     String     @id @default(cuid())
  gameId String
  seatId String
  bid    Int?
  answer String?
  game   SvoyakGame @relation(fields: [gameId], references: [id], onDelete: Cascade)
  seat   SvoyakSeat @relation(fields: [seatId], references: [id], onDelete: Cascade)
  @@unique([gameId, seatId])
  @@map("svoyak_entries")
}
```

`content` on the game is a copy made at Start; until then it equals the pack at creation.
`nameKey` is the trimmed, lower-cased name. Scores live in the state, not on the seat, so Undo
covers them. `arrivedAt` must come from the database: Prisma fills `now()` in the app process, and
two server instances' clocks may differ by more than the press window. `history` holds the state before each host action.

- [x] Load the `prisma-migrate` skill. Add the models. Confirm `DATABASE_URL` and `DIRECT_URL`
  point at `Quiz-game-dev` before any migrate command.
- [x] Create the migration with `--create-only`, append
  `ALTER TABLE "public"."<table>" ENABLE ROW LEVEL SECURITY;` for all seven tables, then apply it on dev.
- [x] Run `yarn prisma:generate`, then `mcp__supabase__get_advisors(type: 'security')`.
  Expected: no "RLS disabled" finding for a `svoyak_` table ("no policy" notices are intended).
- [x] Commit: `feat(svoyak): add tables for the svoyak mode`

### Task 2: Rules of a round (done)

**Files:** Create `src/domain/svoyak/pack.ts`, `state.ts`; tests
`src/tests/domain/svoyak/pack.test.ts`, `state.test.ts`.

**Interfaces, produces:**

```ts
// pack.ts
export type CellType = 'normal' | 'cat' | 'auction' | 'safe' | 'bonus';
export type AnswerLink = { url: string; from?: number; to?: number };
export type PackCell = {
  price: number; type: CellType; question: string; answer: string;
  note?: string; points?: number; clipId?: string; answerClipId?: string; answerLink?: AnswerLink;
};
export type PackTheme = { name: string; cells: PackCell[] };
export type PackRound = { name: string; themes: PackTheme[] };
export type SupergameTheme = Pick<PackCell, 'question' | 'answer' | 'clipId' | 'answerClipId' | 'answerLink'> & { name: string };
export type PackContent = { title: string; rounds: PackRound[]; supergame?: { themes: SupergameTheme[] } };
export type PackProblem = { path: string; message: string };
export function packProblems(content: PackContent): PackProblem[]; // [] means it can be started

// state.ts
export type CellRef = { theme: number; cell: number };
export type OpenQuestion = {
  cell: CellRef; price: number;
  answered: string[];                                  // seats that were wrong on this question
  opening: { id: string; openedAt: number } | null;    // buzzer open, epoch ms
  winner: { seatId: string; reactionMs: number; openingId: string } | null; // its opening stays set until judged
  revealed: boolean;
};
export type GameState = {
  phase: 'lobby' | 'board' | 'question' | 'roundEnd' | 'finished';
  round: number; used: string[];                       // "theme.cell" of the current round
  scores: Record<string, number>; removed: string[];
  chooser: string | null; question: OpenQuestion | null;
};
export type HostAction =
  | { type: 'start'; chooser: string }
  | { type: 'openCell'; theme: number; cell: number }
  | { type: 'openBuzzer' } | { type: 'judge'; correct: boolean }
  | { type: 'nobodyKnows' } | { type: 'backToBoard' }
  | { type: 'setChooser'; seatId: string }
  | { type: 'setScore'; seatId: string; score: number }
  | { type: 'removeSeat'; seatId: string }
  | { type: 'endRound' } | { type: 'nextRound' } | { type: 'finish' };
export type SystemAction = { type: 'pressWon'; openingId: string; seatId: string; reactionMs: number };
export type RuleContext = { content: PackContent; seatIds: string[]; now: number; newId: () => string };
export const initialState: GameState;
export function reduce(state: GameState, action: HostAction | SystemAction, ctx: RuleContext): GameState;
export function mayPress(state: GameState, seatId: string): boolean;
```

`reduce` never mutates its input and throws `Error` with a readable message on an action the phase
does not allow. `seatIds` is every joined seat in join order; active seats are those not in
`removed`. A seat without a score has 0. `ctx.now` is always the database's clock.

- [x] Write `state.test.ts`. A helper `play(...actions)` folds `reduce` from `initialState`, over a
  one-round, 2 × 2 pack with prices 100 and 200, seats `a`, `b`, `c`, and `newId` returning
  `o1`, `o2`, … (restarting on each `play`). Tests and their assertions:

```ts
const won = (seatId: string, openingId = 'o1'): SystemAction =>
  ({ type: 'pressWon', openingId, seatId, reactionMs: 300 });
const open100 = [start('a'), { type: 'openCell', theme: 0, cell: 0 }, { type: 'openBuzzer' }] as const;

it('correct adds the price, reveals, and makes the winner the chooser', () => {
  const s = play(...open100, won('b'), judge(true));
  expect(s.scores.b).toBe(100);
  expect(s.chooser).toBe('b');
  expect(s.question?.revealed).toBe(true);
});
it('wrong takes the price and reopens for the others at once', () => {
  const s = play(...open100, won('b'), judge(false));
  expect(s.scores.b).toBe(-100);
  expect(s.question?.opening?.id).toBe('o2');
  expect(s.question?.winner).toBeNull();
  expect([mayPress(s, 'a'), mayPress(s, 'b'), mayPress(s, 'c')]).toEqual([true, false, true]);
});
it('reveals when the last seat was wrong, and the chooser stays', () => {
  const s = play(...open100, won('a'), judge(false), won('b', 'o2'), judge(false), won('c', 'o3'), judge(false));
  expect(s.question).toMatchObject({ revealed: true, opening: null });
  expect(s.chooser).toBe('a');
});
it('ignores a winner for an opening that is closed or already won', () => {
  const s = play(...open100, won('b'));
  expect(reduce(s, won('c'), ctx)).toEqual(s);
  const next = play(...open100, won('b'), judge(false));
  expect(reduce(next, won('c', 'o1'), ctx)).toEqual(next);
});
it('ends the round after the last cell and starts the next with the lowest score', () => { /* phase 'roundEnd' after backToBoard on cell 4 of 4; nextRound: chooser is the lowest active score, used is [] */ });
it('removing the winner reopens the buzzer; removing the chooser picks the lowest score', () => {
  const s = play(...open100, won('b'), { type: 'removeSeat', seatId: 'b' });
  expect(s.question).toMatchObject({ winner: null, opening: { id: 'o2' } });
  expect(play(start('a'), { type: 'setScore', seatId: 'b', score: -100 }, { type: 'removeSeat', seatId: 'a' }).chooser).toBe('b');
});
```

  Write the round-end test's body from its comment, on a two-round pack. Add one `it.each` proving these throw:
  opening a used cell, opening a cell outside the board, `judge` with no winner, `openBuzzer`
  while open or after the reveal, `openCell` in the lobby, `nextRound` after the last round,
  `start` with an unknown chooser. `start` also throws when `packProblems` is not empty.
- [x] Write `pack.test.ts`: a complete pack gives `[]`; an empty question gives
  `{ path: 'Round 1, Бобры, 300', message: 'question is missing' }`; an empty answer likewise;
  a price below 1 or not whole; no rounds; more than 5 rounds, 8 themes or 8 cells. Until the special
  cells' plan, a `type` other than `normal` gives `message: 'special cells are not supported yet'`,
  and a supergame is accepted and ignored.
- [x] Run `yarn test:run src/tests/domain/svoyak`. Expected: FAIL, modules not found.
- [x] Implement both files. Run again. Expected: PASS.
- [x] Commit: `feat(svoyak): add the rules of a round`

### Task 3: Winner, storage and the service (done)

**Files:** Create `src/domain/svoyak/buzzer.ts`, `src/domain/repositories/svoyak-repository.ts`,
`src/infrastructure/repositories/prisma-svoyak.repository.ts`,
`src/application/services/svoyak-service.ts`; modify `src/application/services/factories.ts`
(add `svoyakService`), `src/lib/join-code.ts` (export `generateShortCode(): string`, the four
characters, and build `generateJoinCode` on it). Tests for each new file.

**Interfaces, produces:**

```ts
// buzzer.ts
export const PRESS_WINDOW_MS = 400;
export const PRESS_GRACE_MS = 50;   // lets a press that arrived in time finish saving
export const MIN_REACTION_MS = 80;
export type Press = { id: string; seatId: string; reactionMs: number; arrivedAt: number };
export function clampReaction(reactionMs: number, openForMs: number): number;
export function pickWinner(presses: Press[]): Press | null;
/** Late: arrived after the window, or would beat a winner that is already fixed. */
export function isLate(press: Press, presses: Press[], winner: { seatId: string; reactionMs: number } | null): boolean;

// svoyak-repository.ts
export type GameRecord = { id: string; ownerId: string; joinCode: string; content: PackContent; state: GameState; version: number;
  canUndo: boolean; now: number };  // now: the database's clock, epoch ms
export type SeatRecord = { id: string; gameId: string; name: string; tokenHash: string; moveOpen: boolean; tested: boolean };
export interface ISvoyakRepository {
  createGame(input: { ownerId: string; packId?: string; joinCode: string; content: PackContent; state: GameState }): Promise<GameRecord | null>; // null: code taken
  findGame(gameId: string): Promise<GameRecord | null>;
  findGameByCode(joinCode: string): Promise<GameRecord | null>;
  listGames(ownerId: string): Promise<GameRecord[]>;
  /** False when the stored version is not `from`. With `keep`, also stores that state for undo. */
  saveState(input: { gameId: string; from: number; state: GameState; keep?: GameState; content?: PackContent }): Promise<boolean>;
  /** Puts back the newest kept state under a new version; false when stale or nothing is kept. */
  undo(gameId: string, from: number): Promise<boolean>;
  listSeats(gameId: string): Promise<SeatRecord[]>;                       // join order
  addSeat(input: { gameId: string; name: string; tokenHash: string }): Promise<SeatRecord | null>; // null: name taken
  markTested(seatId: string): Promise<void>;
  /** One statement: the game and this seat, or null when either is missing. */
  readForPress(gameId: string, seatId: string): Promise<{ game: GameRecord; seat: SeatRecord } | null>;
  /** Inserts; a repeat for the same opening and seat keeps the first row. */
  addPress(input: { gameId: string; seatId: string; openingId: string; reactionMs: number }): Promise<void>;
  /** Presses of one opening and the database's clock, both in epoch ms. */
  listPresses(openingId: string): Promise<{ presses: Press[]; now: number }>;
}

// svoyak-service.ts
export type PressResult = { result: 'won' | 'lost' | 'late' | 'closed' | 'tested'; winnerName?: string; behindMs?: number };
export class SvoyakService {
  constructor(repo: ISvoyakRepository, deps: { wait: (ms: number) => Promise<void>; newId: () => string; newToken: () => string; hostIds: string[] });
  createTestGame(ownerId: string): Promise<{ gameId: string }>;
  listGames(ownerId: string): Promise<GameRecord[]>;
  join(joinCode: string, name: string): Promise<{ gameId: string; seatId: string; token: string }>;
  assertSeat(gameId: string, seatId: string, token: string): Promise<SeatRecord>;
  assertOwner(gameId: string, userId: string): Promise<GameRecord>;
  act(gameId: string, from: number, action: HostAction): Promise<void>;
  undo(gameId: string, from: number): Promise<void>;
  press(input: { gameId: string; seatId: string; token: string; openingId: string | null; reactionMs: number; onSaved: () => Promise<void> }): Promise<PressResult>;
  /** Loads a game with its seats and presses; first settles an opening whose window has passed. */
  load(gameId: string): Promise<{ game: GameRecord; seats: SeatRecord[]; presses: Press[]; settled: boolean }>;
}
export class StaleActionError extends Error {}
```

How a press is decided, in order:

1. `readForPress`, and check the token. In the lobby, mark the seat as tested and return `tested`.
2. `openingId` is not the current one, or the seat may not press: return `closed`. A current
   opening that already has a winner still takes the press, so the remote can list it.
3. Store the press with the clamped reaction. **Steps 1–3 are two database statements in all**: the
   pool holds 2 connections, and presses queueing for one would arrive "late".
4. No winner yet: wait until `PRESS_WINDOW_MS + PRESS_GRACE_MS` after the first arrival, holding no
   connection or transaction.
5. **Settle.** Load the game and the presses. If the opening is gone (judged, revealed, skipped),
   save nothing. If it has a winner, use it. Otherwise `pickWinner` among presses whose seat
   passes `mayPress` (a removed seat does not); none left means nothing to save. `reduce` with
   `pressWon`, then `saveState`; on false, settle again, at most 5 times.
6. Whoever saved the winner calls `onSaved` (the broadcast). Return `won`; `late` when `isLate`;
   `lost` with the winner's name and `behindMs`; or `closed` when the opening is gone.

`load` settles too, after the same 450 ms, when an opening has presses and no winner.

`act` refuses a stale `from` for actions that move the game on. `setScore`, `setChooser` and
`removeSeat` say what the result should be, so they are applied to the newest state instead:
a winner saved at that moment must not cancel them.

- [x] Write `buzzer.test.ts`:

```ts
const p = (seatId: string, reactionMs: number, arrivedAt: number) => ({ id: seatId, seatId, reactionMs, arrivedAt });
it('best reaction in the window beats the first arrival', () =>
  expect(pickWinner([p('misha', 430, 1000), p('lena', 580, 1170), p('anya', 310, 1250)])?.seatId).toBe('anya'));
it('a press after the window never wins', () => {
  const all = [p('misha', 430, 1000), p('oleg', 350, 1401)];
  expect(pickWinner(all)?.seatId).toBe('misha');
  expect(isLate(all[1], all, null)).toBe(true);
});
it('a press saved after the winner was fixed is late if it would have won', () => {
  const all = [p('misha', 430, 1000), p('anya', 310, 1300)];
  expect(isLate(all[1], all, { seatId: 'misha', reactionMs: 430 })).toBe(true);
  expect(isLate(p('lena', 580, 1300), all, { seatId: 'misha', reactionMs: 430 })).toBe(false);
});
it('exactly 400 ms is in time', () => expect(pickWinner([p('a', 430, 1000), p('b', 350, 1400)])?.seatId).toBe('b'));
it('equal reactions: first to arrive', () => expect(pickWinner([p('a', 300, 1100), p('b', 300, 1000)])?.seatId).toBe('b'));
it('clamps', () => expect([clampReaction(5, 900), clampReaction(5000, 900), clampReaction(300, 900), clampReaction(300, 20)]).toEqual([80, 900, 300, 80]));
it('no presses, no winner', () => expect(pickWinner([])).toBeNull());
```

- [x] Write `svoyak-service.test.ts` against an in-memory `ISvoyakRepository` (a small class in the
  test that really checks `from`), with `wait` resolved by hand. Tests:
  - three presses at once store three rows and exactly one `saveState` succeeds; results are one
    `won` and two `lost`, and `onSaved` ran once;
  - `wait` never resolves (the function died): the next `load` 451 ms after the first press returns the
    winner, `settled: true`; at 401 ms it does not settle;
  - the host taps "Nobody knows" during the window: the press returns `closed`, nothing more is saved;
  - the best press belongs to a seat removed during the window: the next best wins;
  - `setScore` with a stale `from` is applied; `judge` with a stale `from` is refused;
  - a host action saved between read and write makes `press` retry, not fail;
  - `act` twice with the same `from`: the second throws `StaleActionError`, and the score changed once;
  - `undo` after a wrong judgement restores the score and the same winner; a second `undo` goes back
    to before `openBuzzer`; `undo` with nothing kept throws `Nothing to undo`;
  - `join`: a taken name ("Аня" against " аня ") throws `That name is taken`; the 31st seat throws
    `This game is full`; joining a finished game throws; the token is stored only as its SHA-256;
  - `assertSeat` with another seat's token throws `Seat not found`; `assertOwner` for another user, and for an
    owner missing from `hostIds`, throws `Game not found`; `createTestGame` for a user missing from
    `hostIds` throws `Not found`.
- [x] Write `prisma-svoyak.repository.test.ts` with the mocked client: `saveState` calls `updateMany` with
  `{ id, version: from }` and returns false on count 0 without writing history; `addSeat` returns null on
  Prisma error `P2002`; `addPress` uses `createMany` with `skipDuplicates` and never
  passes `arrivedAt`; `readForPress` runs one query; `listPresses` returns epoch ms; `undo` restores the newest
  kept state at version + 1, deletes that row, and changes nothing when stale.
- [x] Run the three files. Expected: FAIL. Implement. `saveState` and `undo` run in a `$transaction`.
  `hostIds` comes from `SVOYAK_HOST_IDS` (comma-separated user ids; unset means nobody), added to
  `.env.example` with that comment and **not** to the required checks in `env-validation.ts`.
  `createTestGame` uses a fixed 3 × 3 pack in `src/application/services/svoyak-test-pack.ts`.
- [x] Run again. Expected: PASS. Commit: `feat(svoyak): decide the buzzer and store games`

### Task 4: Three views and the broadcast (done)

**Files:** Create `src/application/dtos/svoyak.dto.ts`, `src/application/mappers/svoyak-views.ts`,
`src/infrastructure/realtime/broadcast-svoyak.ts`; tests for each.

**Interfaces, produces (zod schemas with these inferred types):**

```ts
export type PublicSeat = { id: string; name: string; score: number; tested: boolean };
export type PublicView = {
  gameId: string; version: number; joinCode: string; phase: GameState['phase'];
  roundName: string | null; roundNumber: number; roundCount: number;
  board: { theme: string; cells: { price: number; used: boolean }[] }[]; // [] in the lobby
  seats: PublicSeat[];                                                   // active only, join order
  chooser: string | null;
  question: { theme: string; price: number; openingId: string | null; mayPress: string[];
              winner: { seatId: string; reactionMs: number } | null; revealed: boolean } | null;
};
export type TvView = { public: PublicView; questionText: string | null; answer: string | null };
export type RemoteView = { public: PublicView; questionText: string | null; answer: string | null; note: string | null;
  presses: { seatId: string; reactionMs: number; late: boolean }[]; canUndo: boolean };
export function toPublicView(game: GameRecord, seats: SeatRecord[]): PublicView;
export function toTvView(game: GameRecord, seats: SeatRecord[]): TvView;
export function toRemoteView(game: GameRecord, seats: SeatRecord[], presses: Press[], canUndo: boolean): RemoteView;
// broadcast-svoyak.ts; channel `svoyak:${gameId}`
export function broadcastSvoyakState(view: PublicView): Promise<void>;      // event 'state'
export function broadcastSvoyakRefresh(gameId: string): Promise<void>;      // event 'refresh', payload { gameId }
```

`toPublicView` copies a cell's price and whether it is used, never its type. Pages pass only the game id
to client components, never a `GameRecord`.

- [x] Write the leak test. Build a pack whose every question, answer, note and special type is a unique
  marker (`Q-0-1`, `A-0-1`, `N-0-1`). `start` refuses special types for now, so make the states with a
  normal pack and give the views a `GameRecord` whose content has them. For the lobby, board, open question, open buzzer, winner,
  revealed, round end and finished states, assert on `JSON.stringify(view)`:
  - public: contains no `Q-`, `A-`, `N-` marker in any phase, and no `"type"` key;
  - TV: only the open cell's `Q-`; its `A-` only when revealed; never `N-`; no other cell's marker;
  - remote: the open cell's `Q-`, `A-` and `N-`; `presses` sorted by reaction, late ones last.
- [x] Write the broadcast test: mocks `getSupabaseServerClient`; asserts `httpSend('state', view, { timeout: 2000 })` on
  `svoyak:g1`, that a rejected send resolves with a logged error, and that a missing client does nothing.
- [x] Run. Expected: FAIL. Implement. The broadcast calls `client.channel(name).httpSend(event, payload, { timeout: 2000 })`
  and then `client.removeChannel(channel)`: no socket is opened on the server.
- [x] Run. Expected: PASS. Commit: `feat(svoyak): add the public, TV and remote views`

### Task 5: New decisions in the code, then the routes

Two commits, one review.

#### 5a. Rules, storage and error codes

**Files:** Create `src/domain/svoyak/error.ts` and a migration; modify `schema.prisma`, `pack.ts`, `state.ts`,
`svoyak-service.ts`, `svoyak.dto.ts`, `svoyak-views.ts`, and their tests (the wiring test's `createTestGame` call needs a
language, and the view and DTO tests' expected objects gain `tvLanguage`).

**Interfaces, produces:**

```ts
// error.ts
export const SVOYAK_ERROR_CODES = ['notFound', 'nameTaken', 'gameFull', 'gameOver', 'stale', 'nothingToUndo',
  'busy', 'notNow', 'packIncomplete'] as const;
export type SvoyakErrorCode = (typeof SVOYAK_ERROR_CODES)[number];
export class SvoyakError extends Error { constructor(readonly code: SvoyakErrorCode, message: string) }
// pack.ts
export type CellType = 'normal' | 'cat' | 'bonus' | 'double' | 'thief' | 'all' | 'melt';
export const MAX_ROUNDS = 20;
// state.ts
export type Language = 'en' | 'ru';
// GameState gains `tvLanguage: Language` ('en' in initialState); phones and the remote choose their own (Task 6)
// HostAction gains { type: 'setTvLanguage'; language: Language }, allowed in every phase
// svoyak-service.ts
createTestGame(ownerId: string, tvLanguage: Language): Promise<{ gameId: string }>;
// PublicView gains `tvLanguage: 'en' | 'ru'`
// svoyak.dto.ts also exports, for screens, hooks and svoyak-text.ts, which may import DTOs only:
//   Language, PressResult, HostAction and SvoyakErrorCode (types), and SVOYAK_ERROR_CODES.
//   PressResult moves there from the service, which imports it.
```

```prisma
// SvoyakEntry: drop @@unique([gameId, seatId]); one row per seat for each time the game asks everybody to type
  askId  String
  @@unique([askId, seatId])
  @@index([gameId])
// SvoyakSeat: the score a seat has until the state holds one (late arrivals, Task 9)
  startScore Int @default(0)
model SvoyakCard {        // a played card; like a press, it never rewrites the game's state
  id     String     @id @default(cuid())
  gameId String
  seatId String
  card   String       // 'shield' or 'allin'
  game   SvoyakGame @relation(fields: [gameId], references: [id], onDelete: Cascade)
  seat   SvoyakSeat @relation(fields: [seatId], references: [id], onDelete: Cascade)
  @@unique([seatId])        // one card per player and game: playing one gives up the other
  @@index([gameId])
  @@map("svoyak_cards")
}
// SvoyakGame and SvoyakSeat each gain: cards SvoyakCard[]
```

- [ ] Write the failing tests: 20 rounds are accepted and 21 refused; `setTvLanguage` changes only `tvLanguage`, returns the
  same state when it is already set, and is applied to the newest state when `from` is stale; a game created
  with `'ru'` has a public view with `tvLanguage: 'ru'`; every refusal of the service and of `reduce` is a
  `SvoyakError` with the expected code (`it.each`; `StaleActionError` stays, as a subclass with `stale`; a refusal
  by phase is `notNow`, `start` with pack problems is `packIncomplete`; an unknown player is
  `notFound`; a cell off the board or already played is `notNow`; no free join code is `busy`); `undo` resolves when the settle after it
  throws, and logs the error.
- [ ] In `svoyak-views.test.ts`, use the new types and give the marked cell and supergame theme the types
  `Required<PackCell>` and `Required<SupergameTheme>`, so a field added later must be marked too. The other special
  types stay "not supported yet" until PR D.
- [ ] Run `yarn test:run src/tests/domain/svoyak src/tests/application`. Expected: FAIL. Implement. Expected: PASS.
- [ ] Load `prisma-migrate`. Confirm both database URLs point at `Quiz-game-dev` and `svoyak_entries` is empty. Create the
  migration with `--create-only`, append `ENABLE ROW LEVEL SECURITY` for `svoyak_cards`, apply it on dev, run
  `yarn prisma:generate` and the security advisors. Expected: no "RLS disabled" finding for a `svoyak_` table.
- [ ] Commit: `feat(svoyak): prepare for new cells and two languages`

#### 5b. Routes

**Files:** Create under `src/app/api/svoyak/`; modify `src/proxy.ts` (matcher gains `/host/:path*`) and
`src/tests/proxy.test.ts`; test `src/tests/app/api/svoyak-routes.test.ts`.

| Route | Who | Body or header | Answer |
|---|---|---|---|
| `POST games` | host | `{ test: true, tvLanguage }` | `{ gameId }` |
| `POST join` | anyone, 60 a minute per IP | `{ joinCode, name }` | `{ gameId, seatId, token }` |
| `GET games/[gameId]` | anyone | | `PublicView` |
| `POST games/[gameId]/press` | seat, 60 a minute per seat | `{ seatId, openingId: string \| null, reactionMs }`, `x-seat-token` | `PressResult` |
| `GET games/[gameId]/seat/[seatId]` | seat | `x-seat-token` | `{ seatId, name }` |
| `GET games/[gameId]/tv` | owner | | `TvView` |
| `GET games/[gameId]/remote` | owner | | `RemoteView` |
| `POST games/[gameId]/actions` | owner | `{ from, action }` | `{ ok: true }`, or 409 when stale |
| `POST games/[gameId]/undo` | owner | `{ from }` | `{ ok: true }`, or 409 |

- Errors answer `{ code, error }`, through one helper, `src/app/api/svoyak/error-response.ts`:
  `svoyakErrorResponse(error: unknown): NextResponse`. `notFound` is 404, `stale` 409, other codes 400; a zod error is
  `badInput`, 400; anything else is logged and answered as `unknown`, 500, without its message. The routes add
  `signedOut` (401) and `rateLimited` (429).
- 401 for no signed-in user on owner routes, 404 for a wrong owner, seat or token, 400 for bad input,
  429 over a limit. `joinCode` is trimmed and upper-cased. `reactionMs` is a whole number, 0–600000.
  The press limit's key is the seat id plus a hash of the token sent, so nobody can use
  up another seat's presses; a second limit of 600 a minute per IP covers random tokens. `action` is a zod discriminated union matching `HostAction`; scores are whole numbers within ±1,000,000.
- After a saved action or undo, the route broadcasts the public view before it answers. `join`, and a
  lobby press, broadcast `refresh`. When `load` returns `settled: true`, a GET route broadcasts too.
- `press` exports `maxDuration = 10`.

- [ ] Write the route tests with `getServices` and the broadcasts mocked, following
  `host-quiz-routes.test.ts`: every owner route for owner, other host and signed out; press and seat
  with a missing and a wrong token; 409 on `StaleActionError`; the 61st press in a minute gets 429
  while another seat's still passes; 60 presses with a wrong token do not block the right one; 12 joins from one IP all pass; a broadcast failure does not
  fail the action; a database error gives 500 and code `unknown`, and its message is not in the body.
- [ ] Add to `proxy.test.ts`: `/host/svoyak/g1/tv` matches and redirects when signed out; `/svoyak` and
  `/api/svoyak/join` do not match.
- [ ] Run. Expected: FAIL. Implement. Run. Expected: PASS.
- [ ] Commit: `feat(svoyak): add the game routes`

### Task 6: Screens

Working layouts from the spec's "Screens" table, with today's theme and primitives. The final look is
the Dec 27 design pass; keep markup simple.

**Files:** Create
- `src/lib/svoyak-buzzer-clock.ts`, `src/lib/svoyak-seat-store.ts`, `src/lib/svoyak-text.ts`
- `src/hooks/use-svoyak-public.ts`, `use-svoyak-host.ts` (TV and remote queries, `act`, `undo`), `use-svoyak-buzzer.ts`, `use-svoyak-language.ts`
- `src/components/svoyak/` `join-form.tsx`, `phone-screen.tsx`, `tv-screen.tsx`, `remote-screen.tsx`, `new-test-game-button.tsx`
- pages `src/app/(player)/svoyak/page.tsx` (join, prefilled from `?code=`), `src/app/(player)/svoyak/[gameId]/page.tsx`,
  `src/app/(host)/host/svoyak/page.tsx` (games list and "New test game"), `src/app/(host)/host/svoyak/[gameId]/tv/page.tsx`, `…/remote/page.tsx`

**Interfaces, produces:**

```ts
// svoyak-text.ts
export type SvoyakText;                                       // one key per text; functions where a value goes in
export const svoyakText: Record<Language, SvoyakText>;         // a missing Russian key fails the type check
export function languageOf(acceptLanguage: string | null): Language; // 'ru' when Russian is the first choice, else 'en'
// use-svoyak-language.ts (src/hooks); localStorage key `svoyak:language`, works without storage
export function useSvoyakLanguage(initial: Language): { language: Language; setLanguage: (language: Language) => void };
// svoyak-text.ts
export const errorText = (language: Language, code: string): string; // an unknown code gives the general text
// svoyak-buzzer-clock.ts, pure; the hook feeds it performance.now()
export type BuzzerClock = { openingId: string | null; seenAt: number; blockedUntil: number; pressedOpening: string | null };
export const EARLY_BLOCK_MS = 2000;
export const idleClock: BuzzerClock;
export function seeOpening(c: BuzzerClock, openingId: string | null, now: number): BuzzerClock;
export function touch(c: BuzzerClock, now: number): { clock: BuzzerClock; send: { openingId: string; reactionMs: number } | null };
// svoyak-seat-store.ts, localStorage key `svoyak:seat:${gameId}`; both survive storage being unavailable
export type StoredSeat = { seatId: string; token: string };
export function loadSeat(gameId: string): StoredSeat | null;
export function saveSeat(gameId: string, seat: StoredSeat): void;
// use-svoyak-public.ts
export const svoyakPublicKey = (gameId: string) => ['svoyak', gameId, 'public'] as const;
export function useSvoyakPublic(gameId: string): UseQueryResult<PublicView>;
```

- `useSvoyakPublic`: on `state`, when its version is higher, cancel the poll in flight, then set the data. A poll that
  started after that always replaces what is shown, lower version included, so a forged broadcast
  lasts one poll at most. On `refresh`, invalidate.
- TV and remote subscribe to the same channel. They show the public part of a `state` broadcast at once, so the
  winner's name does not wait for another request, and then refetch their own view.
- The repository has no DOM test setup, and none is added. Logic lives in plain functions tested in Node:
  `applyState(client: QueryClient, view: PublicView): Promise<void>` and `phoneMessage(input: { view: PublicView; seatId: string; clock: BuzzerClock;
  now: number; result: PressResult | null; language: Language }): { title: string; detail: string; canTouch: boolean }` (`src/lib/svoyak-phone-message.ts`).
- Phone: the button reacts to `pointerdown`, with `touch-action: none` and no text selection.
  A press that fails to send is retried twice, with the reaction time of the original touch. Ask for a screen wake lock and ask again on
  `visibilitychange`; ignore a refusal.
- Language: the TV page uses the view's `tvLanguage`. Every other page uses the device's: the server page passes
  `languageOf` of the request, and after mount a choice stored on the device replaces it. All of them have an EN / RU switch, which
  changes only that device. The remote has a second, labelled "TV language", which sends `setTvLanguage`; "New test
  game" asks for the TV's language.
- The host list shows each game with two large buttons, "TV" and "Remote".
- Phone texts, English side (Russian is written with them): "Press", "Wait", "Too early / Blocked for 2 seconds", "Answer aloud / for {price}", "{name} was first / {0.12} s faster than you",
  "{name} was first / Your press arrived too late", "You already answered", lobby "Test your button" then "It works".
- TV: "Start the show" first (plays a short test sound made with Web Audio, so sound is allowed later), then
  lobby (code, QR of `/svoyak?code=…`, names, tested ones lit), board with ranked list, question with winner bar and score strip,
  answer, round table, final table.
- Remote: board copy with "Random cell", which opens an unused cell picked in the browser; 5 s after "Correct" it returns
  to the board by itself, with a bar running down and "Stay" to stop it. The timer sends `backToBoard` with the
  version after "Correct" (the tapped `from` + 1), so an undo or any other tap in between, a score change included,
  cancels it silently; "Open buzzer", "Nobody knows"; right answer, presses with times, "Wrong", "Correct"; "Undo"; chooser. After a 409 it
  refetches and shows "The game moved on, check and tap again". Buttons are disabled while a request runs.

- [ ] Write `svoyak-buzzer-clock.test.ts`:

```ts
it('measures from the moment the opening is seen', () =>
  expect(touch(seeOpening(idleClock, 'o1', 1000), 1310).send).toEqual({ openingId: 'o1', reactionMs: 310 }));
it('an early touch blocks for 2 s and the clock keeps running', () => {
  const early = touch(idleClock, 1000);
  expect(early.send).toBeNull();
  const c = seeOpening(early.clock, 'o1', 1500);
  expect(touch(c, 2999).send).toBeNull();
  expect(touch(c, 3000).send).toEqual({ openingId: 'o1', reactionMs: 1500 });
});
it('a touch while blocked does not extend the block', () => {
  const again = touch(touch(idleClock, 1000).clock, 2000).clock;
  expect(again.blockedUntil).toBe(3000);
});
it('sends once per opening, and seeing it again does not restart the clock', () => {
  const c = seeOpening(seeOpening(idleClock, 'o1', 1000), 'o1', 1200);
  const first = touch(c, 1300);
  expect(first.send?.reactionMs).toBe(300);
  expect(touch(first.clock, 1400).send).toBeNull();
});
```

- [ ] Write `svoyak-text.test.ts`: no text is empty in either language; every one of `SVOYAK_ERROR_CODES` and `badInput`, `signedOut`,
  `rateLimited`, `unknown` has a text; every Russian text holds Cyrillic, except a listed few ("TV", "EN / RU");
  `languageOf` gives `ru` for `ru-RU,ru;q=0.9,en;q=0.8` and `en` for `en-GB,ru;q=0.5`, `pt-PT` and null.
- [ ] Write `use-svoyak-public.test.ts` with a real `QueryClient`: `applyState` cancels an older poll in flight, which then
  does not replace the broadcast; a later poll replaces a forged version 999. Write `svoyak-phone-message.test.ts`: every phone
  text above in both languages, and `canTouch` false on the board (so an early touch counts only while a question is shown). Write
  `svoyak-seat-store.test.ts`: saves, loads, returns null when storage throws or holds junk.
  A seat missing from `view.seats` (removed by the host) gets "The host removed you", in both languages, and keeps its stored
  token, so undoing the removal brings the phone back.
- [ ] Run. Expected: FAIL. Implement. A seat the server no longer knows (404) returns to the join form with "Ask the host to add you
  again". Run. Expected: PASS.
- [ ] Set `SVOYAK_HOST_IDS` in `.env.local` to the dev host's user id.
- [ ] Start the dev server (Vlad allowed it; port 3000 free, `DATABASE_POOL_MAX=10`, `SESSION_JOIN_RATE_LIMIT=100`), and stop it
  afterwards. In Playwright, with one signed-in host context (TV and remote pages) and three phone
  contexts: join, test buttons, start, open a cell, three presses, wrong, second press, correct, undo twice,
  reload a phone mid-question (same name and score, can press), tap "Correct" on a remote made stale by a second
  remote tab (message shown, one score change), switch one phone to Russian mid-game (only that phone changes, no English
  left on it, and it stays Russian after a reload), then the TV from the remote (only the TV changes),
  "Correct" followed by the automatic return, and again with an undo before it. Expected: scores match by hand, no console errors.
- [ ] Commit: `feat(svoyak): add the phone, TV and remote screens`

### Task 7: Measure it, then PR A

**Files:** Create `tests/load/svoyak-buzz.ts`; modify `package.json` (script `svoyak:buzz-test`), `tests/load/README.md`,
`CLAUDE.md` (code map entry for svoyak).

The script takes `BASE_URL`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and has two modes:

- **Local:** with `HOST_COOKIE` (README, "Host session") it creates test games and plays 30 openings by itself. It waits
  out a 429 from the join limit.
- **Production:** with `JOIN_CODE` it only joins 12 seats and presses whenever the buzzer opens, while Vlad opens it from the
  remote. No production session leaves Vlad's browser, as `tests/load/README.md` demands.

It subscribes as a TV. Each seat presses 200–700 ms after its own broadcast arrives. It prints: first press sent → winner
received (median, P95, maximum), presses sent and answered, late presses, and winners slower than another press that was
answered `lost`.

- [ ] Write the script. Run it locally. Expected: 30 openings, 30 winners, `lost 0`, `wrong winner 0`, exit code 0. It exits 1
  if a press gets no answer or a winner is wrong; time alone never fails it.
- [ ] Verify, as separate parallel runs: `yarn lint`, `yarn test:run`, `yarn build`. Report counts.
- [ ] Whole-branch review by `task-reviewer-capable` and a `security-reviewer` pass, in parallel. Fix findings.
- [ ] Draft the PR text, show it, and wait. Then, in this order, each with Vlad's go-ahead: production migration,
  `SVOYAK_HOST_IDS` in Vercel Production, merge.
- [ ] Run the script against production, then the phone test with Vlad:

| Check | Pass |
|---|---|
| Script, 12 phones, 20 openings | P95 at most 1 s, 0 lost, 0 wrong winners |
| 3–5 real phones, iPhone and Android, 20 openings | The room agrees with the winner; nobody has to press twice |
| Lock a phone for a minute, then return | Same seat, can press within 2 s |
| Reload the TV and the remote mid-question | Same question, nothing lost |
| Press just as the host taps "Nobody knows", then Undo | That phone can press again, or its press counts |
| Tap where "Nobody knows" was just as a winner appears | Nothing is judged by accident |
| Scan the QR code again with a phone that plays | "Back to my button" is offered |
| Late presses | At most 1 in 20; if more, raise `DATABASE_POOL_MAX` in production first (Vlad) |

- [ ] Record the numbers in `docs/progress/findings/<date of the run>-svoyak-buzzer-timing.md`. P95 above 1.5 s or any lost
  press: stop, and Vlad decides on direct messaging (spec, "The buzzer"). Between 1 and 1.5 s: report and go on.

---

## PR B: paste a pack, manage seats

Branch `feat/svoyak-packs`, from `origin/master` after PR A.

### Task 8: Packs from pasted JSON

**Files:** Create `src/application/services/svoyak-pack-service.ts`, `src/lib/svoyak-prompt.ts`,
`src/app/api/svoyak/packs/route.ts` (GET list, POST create), `packs/[packId]/route.ts` (GET, PUT, DELETE),
`src/components/svoyak/pack-import.tsx`, page `src/app/(host)/host/svoyak/packs/[packId]/page.tsx`; modify the
repository (pack methods), `svoyak.dto.ts`, `svoyak-service.ts`, `pack.ts`, `state.ts` and their tests (problems have codes now;
`start` builds its message from `path` and `code`), `POST games` (accepts `{ packId, tvLanguage }`), the host list page. Tests for each.

**Interfaces, produces:**

```ts
// pack.ts: PackRound gains `noMinus?: boolean` and `surprises?: number`; problems carry a code instead of a message
export type PackProblemCode = 'notJson' | 'unknownField' | 'wrongType' | 'badValue' | 'questionMissing' | 'answerMissing'
  | 'badPrice' | 'none' | 'tooMany' | 'notSupportedYet';
export type PackProblem = { path: string; code: PackProblemCode; detail?: string }; // detail: the field, line or limit
export const PackImportSchema: z.ZodType<PackContent>; // the spec's format; strict objects; type defaults to 'normal'
export function readPack(json: string): { content: PackContent | null; problems: PackProblem[] };
export const SVOYAK_PROMPT: string;
// svoyak-service.ts; `GameRecord`, and the columns the repository reads, gain `packId: string | null`
createGame(ownerId: string, packId: string, tvLanguage: Language): Promise<{ gameId: string }>;
// svoyak.dto.ts re-exports PackProblem and PackProblemCode for the import screen
export const PACK_JSON_MAX_LENGTH = 500_000;
```

Limits: title and names 1–80 characters, question and note 1000, answer 200, `price` 1–100000, `points` ±100000, link
`https` only and 500 characters, `from`/`to` 0–86400 with `to` after `from`; `surprises` 0–64; at most 20 rounds, 8 themes, 8 cells, 10 supergame
themes; 50 packs a host. A missing or empty question or answer is stored as `''` and reported as a problem (a bonus cell needs no answer); an unknown field or
wrong type fails the import with its place named.

- [ ] Tests: the spec's sample parses (its bonus and cat cells, `noMinus` and `surprises` reported as `notSupportedYet`); a trailing comma gives
  `notJson` with the line; `"pirce"` gives `{ path: 'Round 1, Бобры, cell 2', code: 'unknownField', detail: 'pirce' }`; every code has
  a text in both languages; an `http:` or
  `javascript:` link is refused; 9 themes are refused; JSON wrapped in a Markdown code fence is accepted, because Claude's
  answers often are; another host's pack is 404; `SVOYAK_PROMPT` contains a sample that itself passes `readPack` with no
  problems beyond the unsupported types; editing a pack after a game's Start does not change that game.
- [ ] Run. Expected: FAIL. Implement: paste, a board preview with bad cells in red, "Copy prompt", a confirmation
  before replacing, the line "Check the facts yourself", and a warning (not a problem) on questions above 200 characters. "New game"
  asks for the TV's language. "New game" is disabled while there are problems.
  `act` with `start` copies the pack's current content into the game in the same save (`saveState`'s `content`), and gives `reduce` that
  same new content. A game without a pack keeps its own.
- [ ] Run. Expected: PASS. Commit: `feat(svoyak): import a pack from pasted JSON`

### Task 9: Fixing seats and scores during a game

**Files:** Modify `svoyak-service.ts`, the repository, `remote-screen.tsx`; create route
`games/[gameId]/seats/[seatId]/route.ts` (PATCH, owner): `{ name }` or `{ moveOpen: true }`. Tests.

**Interfaces, produces:** `renameSeat(gameId, seatId, name): Promise<void>`, `openSeatMove(gameId, seatId): Promise<void>`.
`join` with the name of a seat whose `moveOpen` is true gives that seat a new token and closes the move; the old
phone's token stops working.
`addSeat` takes `startScore`, and `SeatRecord` has it: 0 in the lobby, else the lowest active score at that moment.
`withStartScores(state: GameState, seats: SeatRecord[]): GameState` (in the service) fills the scores the state lacks. `act`
uses it before `reduce`, `load` before the views, and `join` before it takes the lowest score, so a late seat keeps its
score after an undo and a join never changes the game's version. It fills only start scores other than 0 and returns the
same object when there is nothing to fill; `act` compares the result of `reduce` with the filled state, so a no-op still
saves nothing. `join` looks for an open move before it checks whether the game is full.

- [ ] Service tests: the move keeps seat id and score, works once, and refuses the old token; renaming to a taken name is
  refused; undoing `removeSeat` brings the seat and its token back; a seat that joins mid-round has the lowest score (−100 when that is the lowest,
  0 in the lobby), two late joins in a row with everybody at 300 or more both get the lowest, keeps it after an undo to before it joined, may press on
  the next opening, and does not make the host's next tap stale; a removed seat's name stays taken; with 30 seats a phone can
  still be moved; `setScore` to the score a late seat already has saves nothing.
- [ ] Remote: a "Scores" panel (set score, rename, move to another phone, remove with a confirmation), "Random" for the
  first chooser, "End round", "Next round", "Finish".
- [ ] Run. Expected: PASS. Commit: `feat(svoyak): let the host fix seats and scores`

### Task 10: Warm-up, one door, a slower last winner, then PR B

**Files:** Modify `state.ts`, `svoyak-service.ts`, `svoyak-views.ts`, `svoyak.dto.ts`, `svoyak-text.ts`, the phone, TV and remote screens,
`src/components/svoyak/join-form.tsx` and its page (both prefill `?name=`), and `src/components/player/player-join-form.tsx`. Create `src/lib/svoyak-code.ts`. Tests for each.

**Interfaces, produces:**

```ts
// state.ts: OpenQuestion.cell becomes `CellRef | null`; null is the warm-up question, price 0
// HostAction gains { type: 'warmUp' } and { type: 'setSlowLastWinner'; on: boolean }
// GameState gains `slowLastWinner: boolean` (false) and `lastCorrect: string | null`
export const LAST_WINNER_DELAY_MS = 200;                    // buzzer.ts
// PublicView.question gains `warmUp: boolean` and `slowed: string | null` (the seat that starts later);
// its `theme` becomes `string | null`, null in the warm-up, and `board` is [] in the warm-up
export function svoyakJoinPath(code: string, name: string): string | null; // svoyak-code.ts; null for a quiz code
```

- [x] Rules tests: `warmUp` works only in the lobby; a correct or wrong warm-up changes no score, `chooser` stays null and
  `lastCorrect` too; `backToBoard` returns to the lobby; `endRound` and `finish` are refused during it; `start` works after it.
  View test: during a warm-up the public view has no theme name and no price of round 1.
  `lastCorrect` follows correct buzzer answers only.
- [x] Service tests: with the switch on, the last winner's 300 ms is stored as 500, so another seat's 450 wins. The delay is added after
  the clamp (`clampReaction(…) + LAST_WINNER_DELAY_MS`): a 300 ms press arriving 320 ms after the opening is stored as 500 too; `behindMs`
  agrees; with it off, nothing is added; `setSlowLastWinner` is applied to the newest state.
- [x] `svoyakJoinPath('abcd', 'Аня')` gives `/svoyak?code=ABCD&name=%D0%90%D0%BD%D1%8F`; `JOIN-ABCD`, `ABC` and `''` give null. The quiz's join form
  asks it before calling its own route, and changes nothing else. A code this mode does not know gives
  "Check the code. Quiz codes start with JOIN-".
- [x] Run. Expected: FAIL. Implement. The warm-up's question and answer are dictionary texts, so the TV view sends null for both.
  The slowed phone shows "You start 0.2 s later". Run. Expected: PASS.
- [x] Run `yarn test:e2e` on the join specs, because the quiz's form changed. Expected: PASS.
- [x] Commit: `feat(svoyak): add the warm-up, one door and a slower last winner`
- [x] Verify, review, draft the PR and wait, as in Task 7. No migration. Then a two-round game on production from a pasted pack.
- [x] Update the spec's status line and the "Work index" in `docs/progress/PROGRESS.md`. Add an ADR: the mode has its own
  tables and one state per game, separate from the quiz.
