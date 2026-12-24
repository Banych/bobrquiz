import { createHash, timingSafeEqual } from 'node:crypto';
import { PlayerNameSchema } from '@application/dtos/player.dto';
import type {
  GameRecord,
  ISvoyakRepository,
  SeatRecord,
} from '@domain/repositories/svoyak-repository';
import {
  clampReaction,
  isLate,
  pickWinner,
  windowLeft,
  type Press,
} from '@domain/svoyak/buzzer';
import {
  initialState,
  mayPress,
  reduce,
  type GameState,
  type HostAction,
} from '@domain/svoyak/state';
import { generateShortCode } from '@lib/join-code';
import { SVOYAK_TEST_PACK } from './svoyak-test-pack';

export const MAX_SEATS = 30;
/** How often a save is tried again when another one came first. */
const MAX_SAVES = 5;
const MAX_CODES = 5;

/**
 * These say what the result should be, so they apply to the newest state: a
 * winner saved at that moment must not cancel them.
 */
const APPLIES_TO_NEWEST: readonly HostAction['type'][] = [
  'setScore',
  'setChooser',
  'removeSeat',
];

export type PressResult = {
  result: 'won' | 'lost' | 'late' | 'closed' | 'tested';
  /** With `lost`: who was first, and by how much. */
  winnerName?: string;
  behindMs?: number;
};

/** The action was based on a version that is no longer the newest. */
export class StaleActionError extends Error {
  constructor() {
    super('The game has moved on. Look at it again.');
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

/** Whether a press of this seat counts, with or without a winner. */
const mayCompete = (state: GameState, seatId: string): boolean =>
  state.question !== null &&
  mayPress({ ...state, question: { ...state.question, winner: null } }, seatId);

const competing = (state: GameState, presses: Press[]): Press[] =>
  presses.filter(({ seatId }) => mayCompete(state, seatId));

export class SvoyakService {
  constructor(
    private readonly repo: ISvoyakRepository,
    private readonly deps: Dependencies
  ) {}

  async createTestGame(ownerId: string): Promise<{ gameId: string }> {
    if (!this.deps.hostIds.includes(ownerId)) throw new Error('Not found');
    for (let attempt = 0; attempt < MAX_CODES; attempt += 1) {
      const game = await this.repo.createGame({
        ownerId,
        joinCode: generateShortCode(),
        content: SVOYAK_TEST_PACK,
        state: initialState,
      });
      if (game) return { gameId: game.id };
    }
    throw new Error('No free join code, try again');
  }

  async listGames(ownerId: string): Promise<GameRecord[]> {
    return this.repo.listGames(ownerId);
  }

  async join(
    joinCode: string,
    name: string
  ): Promise<{ gameId: string; seatId: string; token: string }> {
    const game = await this.repo.findGameByCode(joinCode.trim().toUpperCase());
    if (!game) throw new Error('Game not found');
    if (game.state.phase === 'finished') throw new Error('This game is over');
    const seats = await this.repo.listSeats(game.id);
    if (seats.length >= MAX_SEATS) throw new Error('This game is full');
    const token = this.deps.newToken();
    const seat = await this.repo.addSeat({
      gameId: game.id,
      name: PlayerNameSchema.parse(name),
      tokenHash: hashToken(token),
    });
    if (!seat) throw new Error('That name is taken');
    return { gameId: game.id, seatId: seat.id, token };
  }

  async assertSeat(
    gameId: string,
    seatId: string,
    token: string
  ): Promise<SeatRecord> {
    const seats = await this.repo.listSeats(gameId);
    const seat = seats.find(({ id }) => id === seatId);
    if (!seat || !ownsSeat(seat, token)) throw new Error('Seat not found');
    return seat;
  }

  async assertOwner(gameId: string, userId: string): Promise<GameRecord> {
    const game = await this.requireGame(gameId);
    if (game.ownerId !== userId || !this.deps.hostIds.includes(userId)) {
      throw new Error('Game not found');
    }
    return game;
  }

  async act(gameId: string, from: number, action: HostAction): Promise<void> {
    const toNewest = APPLIES_TO_NEWEST.includes(action.type);
    for (let attempt = 0; attempt < MAX_SAVES; attempt += 1) {
      const game = await this.requireGame(gameId);
      if (!toNewest && game.version !== from) throw new StaleActionError();
      const seats = await this.repo.listSeats(gameId);
      const state = reduce(game.state, action, {
        content: game.content,
        seatIds: seats.map(({ id }) => id),
        now: game.now,
        newId: this.deps.newId,
      });
      const saved = await this.repo.saveState({
        gameId,
        from: game.version,
        state,
        keep: game.state,
      });
      if (saved) return;
    }
    throw new StaleActionError();
  }

  async undo(gameId: string, from: number): Promise<void> {
    const game = await this.requireGame(gameId);
    if (game.version !== from) throw new StaleActionError();
    if (!game.canUndo) throw new Error('Nothing to undo');
    if (!(await this.repo.undo(gameId, from))) throw new StaleActionError();
  }

  /**
   * Stores a press, waits for the window without holding a connection, and
   * says how it ended. `onSaved` runs only in the call that saved the winner.
   */
  async press({
    gameId,
    seatId,
    token,
    openingId,
    reactionMs,
    onSaved,
  }: {
    gameId: string;
    seatId: string;
    token: string;
    openingId: string | null;
    reactionMs: number;
    onSaved: () => Promise<void>;
  }): Promise<PressResult> {
    const read = await this.repo.readForPress(gameId, seatId);
    if (!read || !ownsSeat(read.seat, token)) throw new Error('Seat not found');
    const { game, seat } = read;
    if (game.state.phase === 'lobby') {
      if (!seat.tested) await this.repo.markTested(seatId);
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

    // The second statement: presses queueing for the pool would arrive late
    await this.repo.addPress({
      gameId,
      seatId,
      openingId,
      reactionMs: clampReaction(reactionMs, game.now - opening.openedAt),
    });

    if (!question.winner) {
      const { presses, now } = await this.repo.listPresses(openingId);
      const left = windowLeft(competing(game.state, presses), now);
      if (left > 0) await this.deps.wait(left);
    }
    let settled = await this.settle(gameId, openingId);
    // Longer than expected only when the first presser was removed meanwhile
    while (settled.dueIn > 0) {
      await this.deps.wait(settled.dueIn);
      settled = await this.settle(gameId, openingId);
    }
    if (settled.saved) await onSaved();
    return this.pressResult(settled, seatId, openingId);
  }

  /**
   * A game with its seats and the presses of the current opening. First names
   * the winner of an opening whose window has passed, in case the function
   * that was waiting for it died.
   */
  async load(gameId: string): Promise<{
    game: GameRecord;
    seats: SeatRecord[];
    presses: Press[];
    settled: boolean;
  }> {
    const { game, presses, saved } = await this.settle(gameId);
    const seats = await this.repo.listSeats(gameId);
    return { game, seats, presses, settled: saved };
  }

  /**
   * Saves the winner of the current opening once its window has passed. With
   * `openingId`, only when that is still the current one.
   */
  private async settle(gameId: string, openingId?: string): Promise<Settled> {
    let game = await this.requireGame(gameId);
    let presses: Press[] = [];
    for (let attempt = 0; attempt < MAX_SAVES; attempt += 1) {
      if (attempt > 0) game = await this.requireGame(gameId);
      const question = game.state.question;
      const opening = question?.opening;
      if (!opening || (openingId !== undefined && opening.id !== openingId)) {
        return { game, presses: [], saved: false, dueIn: 0 };
      }
      const read = await this.repo.listPresses(opening.id);
      presses = read.presses;
      const valid = competing(game.state, presses);
      const best = pickWinner(valid);
      if (question.winner || !best) {
        return { game, presses, saved: false, dueIn: 0 };
      }
      const dueIn = windowLeft(valid, read.now);
      if (dueIn > 0) return { game, presses, saved: false, dueIn };

      const { seatId, reactionMs } = best;
      const state = reduce(
        game.state,
        { type: 'pressWon', openingId: opening.id, seatId, reactionMs },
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
          game: { ...game, state, version },
          presses,
          saved: true,
          dueIn: 0,
        };
      }
    }
    return { game, presses, saved: false, dueIn: 0 };
  }

  private async pressResult(
    { game, presses }: Settled,
    seatId: string,
    openingId: string
  ): Promise<PressResult> {
    const question = game.state.question;
    if (question?.opening?.id !== openingId) return { result: 'closed' };
    const valid = competing(game.state, presses);
    const mine = valid.find((press) => press.seatId === seatId);
    // Removed from the game while waiting
    if (!mine) return { result: 'closed' };
    const { winner } = question;
    // The press is stored: pressing again, or the next load, finds the winner
    if (!winner) throw new Error('The game is busy, press again');
    if (winner.seatId === seatId) return { result: 'won' };
    if (isLate(mine, valid, winner)) return { result: 'late' };
    const seats = await this.repo.listSeats(game.id);
    return {
      result: 'lost',
      winnerName: seats.find(({ id }) => id === winner.seatId)?.name,
      behindMs: mine.reactionMs - winner.reactionMs,
    };
  }

  private async requireGame(gameId: string): Promise<GameRecord> {
    const game = await this.repo.findGame(gameId);
    if (!game) throw new Error('Game not found');
    return game;
  }
}
