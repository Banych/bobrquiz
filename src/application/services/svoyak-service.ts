import { createHash, timingSafeEqual } from 'node:crypto';
import { PlayerNameSchema } from '@application/dtos/player.dto';
import type {
  OwnAnswer,
  PressResult,
  WriteAnswerResult,
} from '@application/dtos/svoyak.dto';
import {
  seatNameKey,
  type GameRecord,
  type ISvoyakRepository,
  type SeatRecord,
} from '@domain/repositories/svoyak-repository';
import {
  clampReaction,
  isLate,
  LAST_WINNER_DELAY_MS,
  pickWinner,
  windowLeft,
  type Press,
} from '@domain/svoyak/buzzer';
import { SvoyakError } from '@domain/svoyak/error';
import { packProblems, type PackContent } from '@domain/svoyak/pack';
import {
  initialState,
  isBeforeStart,
  mayPress,
  reduce,
  scoreOf,
  slowedSeat,
  type GameState,
  type HostAction,
  type Language,
} from '@domain/svoyak/state';
import type { Entry } from '@domain/svoyak/writing';
import { generateShortCode } from '@lib/join-code';
import { SVOYAK_TEST_PACK } from './svoyak-test-pack';

/** How often a save is tried again when another one came first. */
const MAX_SAVES = 5;
const MAX_CODES = 5;
/**
 * The first presser names the winner. The others look this much later: they
 * matter only when its function died, and must not queue in front of it.
 */
const HELPER_DELAY_MS = 250;

/**
 * These say what the result should be, so they apply to the newest state: a
 * winner saved at that moment must not cancel them.
 */
const APPLIES_TO_NEWEST: readonly HostAction['type'][] = [
  'setScore',
  'setChooser',
  'removeSeat',
  'setTvLanguage',
  'setSlowLastWinner',
  'playClip',
  'pauseClip',
  'restartClip',
  // Names the start it is about
  'clipStarted',
];

/** Undo steps over these, to the host's last move in the game. */
const WITHOUT_UNDO: readonly HostAction['type'][] = [
  'playClip',
  'pauseClip',
  'restartClip',
  'clipStarted',
];

/** The action was based on a version that is no longer the newest. */
export class StaleActionError extends SvoyakError {
  constructor() {
    super('stale', 'The game has moved on. Look at it again.');
    this.name = 'StaleActionError';
  }
}

type Dependencies = {
  wait: (ms: number) => Promise<void>;
  newId: () => string;
  newToken: () => string;
  /** Users who may host this mode. */
  hostIds: string[];
};

type Settled = {
  game: GameRecord;
  /** Every press of the game's current opening. */
  presses: Press[];
  /** This call saved the winner. */
  saved: boolean;
  /** Ms until the winner can be picked; 0 when there is nothing to wait for. */
  dueIn: number;
};

const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

const ownsSeat = (seat: SeatRecord, token: string): boolean => {
  const stored = Buffer.from(seat.tokenHash);
  const given = Buffer.from(hashToken(token));
  return stored.length === given.length && timingSafeEqual(stored, given);
};

/**
 * The state with the scores of late arrivals, whose seats hold them until an
 * action saves them. So a join never changes the game's version, and an undo
 * to before it keeps the score. Before the start everybody has 0, also after
 * an undo of it. The same object when nothing is missing.
 */
export const withStartScores = (
  state: GameState,
  seats: SeatRecord[]
): GameState => {
  if (isBeforeStart(state)) return state;
  const missing = seats.filter(
    ({ id, startScore }) => startScore !== 0 && !(id in state.scores)
  );
  if (missing.length === 0) return state;
  const added = missing.map(({ id, startScore }) => [id, startScore]);
  return {
    ...state,
    scores: { ...state.scores, ...Object.fromEntries(added) },
  };
};

/** What a seat that joins now starts with. */
const startScoreFor = (state: GameState, seats: SeatRecord[]): number => {
  if (isBeforeStart(state)) return 0;
  const filled = withStartScores(state, seats);
  const scores = seats
    .filter(({ id }) => !state.removed.includes(id))
    .map(({ id }) => scoreOf(filled, id));
  return scores.length > 0 ? Math.min(...scores) : 0;
};

/** Whether a press of this seat counts, with or without a winner. */
const mayCompete = (state: GameState, seatId: string): boolean =>
  state.question !== null &&
  mayPress({ ...state, question: { ...state.question, winner: null } }, seatId);

const competing = (state: GameState, presses: Press[]): Press[] =>
  presses.filter(({ seatId }) => mayCompete(state, seatId));

/** No winner was found, by a settle that did not know about this press. */
const isUnseen = (
  { game, presses }: Settled,
  own: Press,
  openingId: string
): boolean => {
  const question = game.state.question;
  return (
    question?.opening?.id === openingId &&
    question.winner === null &&
    !presses.some(({ id }) => id === own.id)
  );
};

/** What it tells is stored by now, and polling shows it: only log a failure. */
const notify = async (
  name: string,
  callback: () => Promise<void>
): Promise<void> => {
  try {
    await callback();
  } catch (error) {
    console.error(`[svoyak] ${name} failed`, error);
  }
};

export class SvoyakService {
  /**
   * The settle that runs now for a game, shared by the presses in this process.
   * Only a speed-up: the save itself decides between processes.
   */
  private readonly settling = new Map<
    string,
    { openingId: string; result: Promise<Settled> }
  >();

  constructor(
    private readonly repo: ISvoyakRepository,
    private readonly deps: Dependencies
  ) {}

  mayHost(userId: string): boolean {
    return this.deps.hostIds.includes(userId);
  }

  async createTestGame(
    ownerId: string,
    tvLanguage: Language
  ): Promise<{ gameId: string }> {
    if (!this.mayHost(ownerId)) throw new SvoyakError('notFound', 'Not found');
    return this.newGame({ ownerId, content: SVOYAK_TEST_PACK, tvLanguage });
  }

  async createGame(
    ownerId: string,
    packId: string,
    tvLanguage: Language
  ): Promise<{ gameId: string }> {
    const pack = this.mayHost(ownerId)
      ? await this.repo.findPack(packId)
      : null;
    if (pack?.ownerId !== ownerId)
      throw new SvoyakError('notFound', 'Pack not found');
    const { content } = pack;
    if (packProblems(content).length > 0)
      throw new SvoyakError('packIncomplete', 'The pack is not finished');
    return this.newGame({ ownerId, packId, content, tvLanguage });
  }

  private async newGame({
    tvLanguage,
    ...input
  }: {
    ownerId: string;
    packId?: string;
    content: PackContent;
    tvLanguage: Language;
  }): Promise<{ gameId: string }> {
    for (let attempt = 0; attempt < MAX_CODES; attempt += 1) {
      const game = await this.repo.createGame({
        ...input,
        joinCode: generateShortCode(),
        state: { ...initialState, tvLanguage },
      });
      if (game) return { gameId: game.id };
    }
    throw new SvoyakError('busy', 'No free join code, try again');
  }

  async listGames(ownerId: string): Promise<GameRecord[]> {
    if (!this.mayHost(ownerId)) return [];
    return this.repo.listGames(ownerId);
  }

  async join(
    joinCode: string,
    name: string
  ): Promise<{ gameId: string; seatId: string; token: string }> {
    const game = await this.repo.findGameByCode(joinCode.trim().toUpperCase());
    if (!game) throw new SvoyakError('notFound', 'Game not found');
    if (game.state.phase === 'finished')
      throw new SvoyakError('gameOver', 'This game is over');
    const token = this.deps.newToken();
    const tokenHash = hashToken(token);
    const seatName = PlayerNameSchema.parse(name);
    const seats = await this.repo.listSeats(game.id);
    // First, because a phone can be replaced in a full game too
    const moving = seats.find(
      (seat) =>
        seat.moveOpen &&
        !game.state.removed.includes(seat.id) &&
        seatNameKey(seat.name) === seatNameKey(seatName)
    );
    if (moving && (await this.repo.moveSeat(moving.id, tokenHash))) {
      return { gameId: game.id, seatId: moving.id, token };
    }
    const seat = await this.repo.addSeat({
      gameId: game.id,
      name: seatName,
      tokenHash,
      startScore: startScoreFor(game.state, seats),
    });
    if (seat === 'full') throw new SvoyakError('gameFull', 'This game is full');
    if (seat === 'taken')
      throw new SvoyakError('nameTaken', 'That name is taken');
    return { gameId: game.id, seatId: seat.id, token };
  }

  async assertSeat(
    gameId: string,
    seatId: string,
    token: string
  ): Promise<SeatRecord> {
    const seats = await this.repo.listSeats(gameId);
    const seat = seats.find(({ id }) => id === seatId);
    if (!seat || !ownsSeat(seat, token))
      throw new SvoyakError('notFound', 'Seat not found');
    return seat;
  }

  async renameSeat(
    gameId: string,
    seatId: string,
    name: string
  ): Promise<void> {
    await this.requireSeat(gameId, seatId);
    const renamed = await this.repo.renameSeat(
      seatId,
      PlayerNameSchema.parse(name)
    );
    if (renamed === 'taken')
      throw new SvoyakError('nameTaken', 'That name is taken');
  }

  /**
   * While open, the next phone that joins with the seat's name gets the seat,
   * and the old phone's token stops working.
   */
  async setSeatMove(
    gameId: string,
    seatId: string,
    open: boolean
  ): Promise<void> {
    await this.requireSeat(gameId, seatId);
    await this.repo.setMoveOpen(seatId, open);
  }

  async assertOwner(gameId: string, userId: string): Promise<GameRecord> {
    const game = await this.requireGame(gameId);
    if (game.ownerId !== userId || !this.mayHost(userId)) {
      throw new SvoyakError('notFound', 'Game not found');
    }
    return game;
  }

  async act(gameId: string, from: number, action: HostAction): Promise<void> {
    const toNewest = APPLIES_TO_NEWEST.includes(action.type);
    for (let attempt = 0; attempt < MAX_SAVES; attempt += 1) {
      const game = await this.requireGame(gameId);
      if (!toNewest && game.version !== from) throw new StaleActionError();
      const seats = await this.repo.listSeats(gameId);
      const before = withStartScores(game.state, seats);
      const content = await this.contentFor(game, action);
      const entries =
        action.type === 'confirmWriting' ? await this.entriesOf(game) : [];
      const state = reduce(before, action, {
        content: content ?? game.content,
        seatIds: seats.map(({ id }) => id),
        now: game.now,
        newId: this.deps.newId,
        entries,
      });
      // Nothing changed: an undo step for it would look broken
      if (state === before) return;
      const saved = await this.repo.saveState({
        gameId,
        from: game.version,
        state,
        ...(!WITHOUT_UNDO.includes(action.type) && { keep: game.state }),
        ...(content && { content }),
      });
      if (saved) return;
    }
    throw new StaleActionError();
  }

  /** At "Start" the game takes its pack as it is now; later edits don't count. */
  private async contentFor(
    { packId }: GameRecord,
    action: HostAction
  ): Promise<PackContent | null> {
    if (action.type !== 'start' || packId === null) return null;
    return (await this.repo.findPack(packId))?.content ?? null;
  }

  /** What was typed for the open question, until the state itself holds it. */
  private async entriesOf({ state }: GameRecord): Promise<Entry[]> {
    const { writing, revealed } = state.question ?? {};
    return writing && !revealed ? this.repo.listEntries(writing.askId) : [];
  }

  private async readSeat(
    gameId: string,
    seatId: string,
    token: string
  ): Promise<{ game: GameRecord; seat: SeatRecord }> {
    const read = await this.repo.readForPress(gameId, seatId);
    if (!read || !ownsSeat(read.seat, token))
      throw new SvoyakError('notFound', 'Seat not found');
    return read;
  }

  /** Stores what a phone's player has typed so far, in place of the last text. */
  async writeAnswer({
    gameId,
    seatId,
    token,
    askId,
    answer,
  }: {
    gameId: string;
    seatId: string;
    token: string;
    askId: string;
    answer: string;
  }): Promise<WriteAnswerResult> {
    const { game } = await this.readSeat(gameId, seatId, token);
    if (game.state.removed.includes(seatId)) return { result: 'closed' };
    // Checks the ask itself, in the same statement that stores the text
    const saved = await this.repo.saveAnswer({ gameId, seatId, askId, answer });
    return { result: saved ? 'saved' : 'closed' };
  }

  /** For a phone that was loaded again: its own text, and nobody else's. */
  async ownAnswer(
    gameId: string,
    seatId: string,
    token: string
  ): Promise<OwnAnswer> {
    const { game } = await this.readSeat(gameId, seatId, token);
    const askId = game.state.question?.writing?.askId;
    if (!askId) return { askId: null, answer: '' };
    const entries = await this.repo.listEntries(askId);
    const own = entries.find((entry) => entry.seatId === seatId);
    return { askId, answer: own?.answer ?? '' };
  }

  async undo(gameId: string, from: number): Promise<void> {
    const game = await this.requireGame(gameId);
    if (game.version !== from) throw new StaleActionError();
    if (!game.canUndo)
      throw new SvoyakError('nothingToUndo', 'Nothing to undo');
    if (!(await this.repo.undo(gameId, from))) throw new StaleActionError();
    // The state that came back may be older than its opening's winner
    try {
      await this.settle(gameId);
    } catch (error) {
      // The undo is saved, and the next load names the winner
      console.error('[svoyak] settle failed after an undo', error);
    }
  }

  /**
   * Stores a press, waits for the window without holding a connection, and
   * says how it ended. `onSaved` runs only in the call that saved the winner,
   * `onTested` only in the one that lit the seat in the lobby.
   */
  async press({
    gameId,
    seatId,
    token,
    openingId,
    reactionMs,
    onSaved,
    onTested,
  }: {
    gameId: string;
    seatId: string;
    token: string;
    openingId: string | null;
    reactionMs: number;
    onSaved: () => Promise<void>;
    onTested: () => Promise<void>;
  }): Promise<PressResult> {
    const { game, seat } = await this.readSeat(gameId, seatId, token);
    if (game.state.phase === 'lobby') {
      if (!seat.tested && (await this.repo.markTested(seatId))) {
        await notify('onTested', onTested);
      }
      return { result: 'tested' };
    }
    const question = game.state.question;
    const opening = question?.opening;
    if (
      !opening ||
      opening.id !== openingId ||
      !mayCompete(game.state, seatId)
    ) {
      return { result: 'closed' };
    }

    const delay = slowedSeat(game.state) === seatId ? LAST_WINNER_DELAY_MS : 0;
    // The second statement: presses queueing for the pool would arrive late
    await this.repo.addPress({
      gameId,
      seatId,
      openingId,
      reactionMs:
        clampReaction(reactionMs, game.now - opening.openedAt) + delay,
    });

    const { presses, now } = await this.repo.listPresses(openingId);
    const own = presses.find((press) => press.seatId === seatId);
    if (!own) throw new SvoyakError('notFound', 'Game not found');
    if (question.winner) {
      return this.pressResult(game, presses, own, openingId);
    }

    const rivals = competing(game.state, presses);
    const isFirst = rivals.every(({ arrivedAt }) => arrivedAt >= own.arrivedAt);
    const helperDelay = isFirst ? 0 : HELPER_DELAY_MS;
    const untilDue = windowLeft(rivals, now) + helperDelay;
    if (untilDue > 0) await this.deps.wait(untilDue);
    let settled = await this.settleTogether(gameId, openingId);
    // Not decided yet: the first presser was removed meanwhile, which moves the
    // window, or the shared settle had read the presses before this one
    while (settled.dueIn > 0 || isUnseen(settled, own, openingId)) {
      if (settled.dueIn > 0) await this.deps.wait(settled.dueIn + helperDelay);
      settled = await this.settleTogether(gameId, openingId);
    }
    if (settled.saved) await notify('onSaved', onSaved);
    return this.pressResult(settled.game, settled.presses, own, openingId);
  }

  /**
   * A game with its seats, the presses of the current opening and what was typed
   * for the open question. First names
   * the winner of an opening whose window has passed, in case the function
   * that was waiting for it died.
   */
  async load(gameId: string): Promise<{
    game: GameRecord;
    seats: SeatRecord[];
    presses: Press[];
    entries: Entry[];
    settled: boolean;
  }> {
    const { game, presses, saved } = await this.settle(gameId);
    const seats = await this.repo.listSeats(gameId);
    const entries = await this.entriesOf(game);
    const state = withStartScores(game.state, seats);
    return {
      game: { ...game, state },
      seats,
      presses,
      entries,
      settled: saved,
    };
  }

  /** `settle` for a press; at most one runs per opening in this process. */
  private async settleTogether(
    gameId: string,
    openingId: string
  ): Promise<Settled> {
    const running = this.settling.get(gameId);
    if (running?.openingId === openingId) {
      return { ...(await running.result), saved: false };
    }
    // Replaces an entry of an older opening whose query never came back
    const entry = { openingId, result: this.settle(gameId, openingId) };
    this.settling.set(gameId, entry);
    try {
      return await entry.result;
    } finally {
      if (this.settling.get(gameId) === entry) this.settling.delete(gameId);
    }
  }

  /**
   * Saves the winner of the current opening once its window has passed. With
   * `openingId`, only when that is still the current one.
   */
  private async settle(gameId: string, openingId?: string): Promise<Settled> {
    for (let attempt = 1; ; attempt += 1) {
      const read = await this.repo.readForSettle(gameId);
      if (!read) throw new SvoyakError('notFound', 'Game not found');
      const { game, presses } = read;
      const undecided = { game, presses, saved: false, dueIn: 0 };
      const question = game.state.question;
      const opening = question?.opening;
      if (!opening || (openingId !== undefined && opening.id !== openingId)) {
        return undecided;
      }
      const valid = competing(game.state, presses);
      const best = pickWinner(valid);
      if (question.winner || !best) return undecided;
      const dueIn = windowLeft(valid, game.now);
      if (dueIn > 0) return { ...undecided, dueIn };

      const { seatId, reactionMs, arrivedAt } = best;
      const state = reduce(
        game.state,
        {
          type: 'pressWon',
          openingId: opening.id,
          seatId,
          reactionMs,
          arrivedAt,
        },
        {
          content: game.content,
          // Naming a winner does not look at the list of seats
          seatIds: [],
          now: game.now,
          newId: this.deps.newId,
        }
      );
      // No `keep`: undo steps over the winner, to the host's last action
      const saved = await this.repo.saveState({
        gameId,
        from: game.version,
        state,
      });
      if (saved) {
        const version = game.version + 1;
        return {
          ...undecided,
          game: { ...game, state, version },
          saved: true,
        };
      }
      if (attempt === MAX_SAVES) return undecided;
    }
  }

  private async pressResult(
    game: GameRecord,
    presses: Press[],
    own: Press,
    openingId: string
  ): Promise<PressResult> {
    const question = game.state.question;
    // Judged, revealed or skipped, or this seat was removed, while waiting
    if (
      question?.opening?.id !== openingId ||
      !mayCompete(game.state, own.seatId)
    ) {
      return { result: 'closed' };
    }
    const { winner } = question;
    // The press is stored: pressing again, or the next load, finds the winner
    if (!winner) throw new SvoyakError('busy', 'The game is busy, press again');
    if (winner.seatId === own.seatId) return { result: 'won' };
    if (isLate(own, competing(game.state, presses), winner)) {
      return { result: 'late' };
    }
    const seats = await this.repo.listSeats(game.id);
    return {
      result: 'lost',
      winnerName: seats.find(({ id }) => id === winner.seatId)?.name,
      behindMs: own.reactionMs - winner.reactionMs,
    };
  }

  /** A seat of this game that the host has not removed. */
  private async requireSeat(gameId: string, seatId: string): Promise<void> {
    const { state } = await this.requireGame(gameId);
    const seats = await this.repo.listSeats(gameId);
    if (
      state.removed.includes(seatId) ||
      !seats.some(({ id }) => id === seatId)
    )
      throw new SvoyakError('notFound', 'Seat not found');
  }

  private async requireGame(gameId: string): Promise<GameRecord> {
    const game = await this.repo.findGame(gameId);
    if (!game) throw new SvoyakError('notFound', 'Game not found');
    return game;
  }
}
