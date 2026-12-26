import type { Press } from '@domain/svoyak/buzzer';
import type { ClipContentType } from '@domain/svoyak/clip';
import type { PackContent } from '@domain/svoyak/pack';
import type { GameState } from '@domain/svoyak/state';
import type { Entry } from '@domain/svoyak/writing';

export type PackRecord = {
  id: string;
  ownerId: string;
  title: string;
  content: PackContent;
};

/** An uploaded file of a pack, or a place kept for one until it is `ready`. */
export type ClipRecord = {
  id: string;
  packId: string;
  path: string;
  contentType: ClipContentType;
  /** As announced until the file is there, then its real size. */
  bytes: number;
  /** The name of the file on the host's device. */
  name: string;
  ready: boolean;
};

export type GameRecord = {
  id: string;
  /** Null for the test game, and once the pack is deleted. */
  packId: string | null;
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
  /** Its score until the game's state holds one. */
  startScore: number;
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
  /**
   * Null when the owner has `limit` packs already. An owner's creations wait
   * for each other, so that many at once cannot pass the limit.
   */
  createPack(input: {
    ownerId: string;
    title: string;
    content: PackContent;
    limit: number;
  }): Promise<PackRecord | null>;
  findPack(packId: string): Promise<PackRecord | null>;
  /** Newest first. */
  listPacks(ownerId: string): Promise<PackRecord[]>;
  /**
   * `clipMissing` when the content uses a clip that is not ready in this pack.
   * Waits for a `releaseClip` of the pack, and the other way round.
   */
  updatePack(input: PackRecord): Promise<'saved' | 'notFound' | 'clipMissing'>;
  /** Its games stay. False when this owner has no such pack. */
  deletePack(packId: string, ownerId: string): Promise<boolean>;
  /**
   * Null when the owner's clips, unfinished ones too, would pass a limit. An
   * owner's calls wait for each other, like in `createPack`.
   */
  addClip(
    input: Omit<ClipRecord, 'id' | 'ready'> & {
      ownerId: string;
      maxClips: number;
      maxBytes: number;
    }
  ): Promise<ClipRecord | null>;
  findClip(packId: string, clipId: string): Promise<ClipRecord | null>;
  listReadyClips(packId: string): Promise<ClipRecord[]>;
  /** What all the owner's clips take, unfinished ones too. */
  clipBytes(ownerId: string): Promise<number>;
  /** Of all the owner's packs: never finished, and reserved before that time. */
  listUnfinishedClips(ownerId: string, before: Date): Promise<ClipRecord[]>;
  /**
   * Makes it ready, with its real size. False when it is gone, released, or
   * reserved before `since`: its file may be being deleted.
   */
  finishClip(clipId: string, bytes: number, since: Date): Promise<boolean>;
  /**
   * Before a clip's file is deleted: no save can use the clip from here on, and
   * the next cleanup of unfinished clips takes it. False, and no change, when
   * the stored pack uses it.
   */
  releaseClip(packId: string, clipId: string): Promise<boolean>;
  deleteClips(clipIds: string[]): Promise<void>;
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
    startScore: number;
  }): Promise<SeatRecord | 'taken' | 'full'>;
  /** `taken` when another seat of the game has the name, removed ones too. */
  renameSeat(seatId: string, name: string): Promise<'renamed' | 'taken'>;
  /** Lets the next phone that joins with the seat's name take it over. */
  setMoveOpen(seatId: string, open: boolean): Promise<void>;
  /** Gives the seat to a new phone; false when its move is not open. */
  moveSeat(seatId: string, tokenHash: string): Promise<boolean>;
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
  /**
   * Replaces what the seat has typed for `askId`. False, and no change, unless
   * the game is taking answers for it now: once a close is saved, no answer
   * that was on its way can follow. The last save to arrive wins, so a phone
   * sends one at a time, and its newest text again after a failure.
   */
  saveAnswer(input: {
    gameId: string;
    seatId: string;
    askId: string;
    answer: string;
  }): Promise<boolean>;
  /** Seats that have typed nothing yet are missing. */
  listEntries(askId: string): Promise<Entry[]>;
}
