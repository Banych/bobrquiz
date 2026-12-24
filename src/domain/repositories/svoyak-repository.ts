import type { Press } from '@domain/svoyak/buzzer';
import type { PackContent } from '@domain/svoyak/pack';
import type { GameState } from '@domain/svoyak/state';

export type GameRecord = {
  id: string;
  ownerId: string;
  joinCode: string;
  content: PackContent;
  state: GameState;
  version: number;
  canUndo: boolean;
  /** The database's clock when the game was read, epoch ms. */
  now: number;
};

export type SeatRecord = {
  id: string;
  gameId: string;
  name: string;
  tokenHash: string;
  moveOpen: boolean;
  /** Pressed its button in the lobby. */
  tested: boolean;
};

/**
 * Two names with the same key are the same name in one game. Invisible
 * characters don't count: the host could not tell the two seats apart.
 */
export const seatNameKey = (name: string): string =>
  name
    .normalize('NFKC')
    .replace(/\p{Cf}/gu, '')
    .trim()
    .toLowerCase();

export interface ISvoyakRepository {
  /** Null when the join code is taken. */
  createGame(input: {
    ownerId: string;
    packId?: string;
    joinCode: string;
    content: PackContent;
    state: GameState;
  }): Promise<GameRecord | null>;
  findGame(gameId: string): Promise<GameRecord | null>;
  findGameByCode(joinCode: string): Promise<GameRecord | null>;
  /** Newest first. */
  listGames(ownerId: string): Promise<GameRecord[]>;
  /**
   * False when the stored version is not `from`. With `keep`, also stores that
   * state for undo.
   */
  saveState(input: {
    gameId: string;
    from: number;
    state: GameState;
    keep?: GameState;
    content?: PackContent;
  }): Promise<boolean>;
  /**
   * Puts back the newest kept state under a new version; false when stale or
   * nothing is kept.
   */
  undo(gameId: string, from: number): Promise<boolean>;
  /** In join order. */
  listSeats(gameId: string): Promise<SeatRecord[]>;
  /**
   * `full` by `isGameFull`, and `taken` when the name is. Joins of one game
   * wait for each other, so that many at once cannot pass the limit.
   */
  addSeat(input: {
    gameId: string;
    name: string;
    tokenHash: string;
  }): Promise<SeatRecord | 'taken' | 'full'>;
  /** True only for the call that changed it. */
  markTested(seatId: string): Promise<boolean>;
  /** One statement: the game and this seat, or null when either is missing. */
  readForPress(
    gameId: string,
    seatId: string
  ): Promise<{ game: GameRecord; seat: SeatRecord } | null>;
  /** Inserts; a repeat for the same opening and seat keeps the first row. */
  addPress(input: {
    gameId: string;
    seatId: string;
    openingId: string;
    reactionMs: number;
  }): Promise<void>;
  /**
   * One statement: the game and the presses of its current opening, none when
   * the buzzer is not open. Null when the game is missing.
   */
  readForSettle(
    gameId: string
  ): Promise<{ game: GameRecord; presses: Press[] } | null>;
  /** Presses of one opening and the database's clock, both in epoch ms. */
  listPresses(openingId: string): Promise<{ presses: Press[]; now: number }>;
}
