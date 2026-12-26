import {
  seatNameKey,
  type ClipRecord,
  type GameRecord,
  type ISvoyakRepository,
  type PackRecord,
  type SeatRecord,
} from '@domain/repositories/svoyak-repository';
import type { Press } from '@domain/svoyak/buzzer';
import { clipRefs } from '@domain/svoyak/clip';
import type { PackContent } from '@domain/svoyak/pack';
import { isGameFull, type GameState } from '@domain/svoyak/state';
import type { Entry } from '@domain/svoyak/writing';

type StoredGame = Omit<GameRecord, 'canUndo' | 'now'> & {
  kept: GameState[];
};

const toClip = ({
  id,
  packId,
  path,
  contentType,
  bytes,
  name,
  ready,
}: ClipRecord): ClipRecord => ({
  id,
  packId,
  path,
  contentType,
  bytes,
  name,
  ready,
});

/**
 * Behaves like the tables for the service's tests: `clock` is the database's
 * clock, a save really checks `from`, and records are copies.
 */
export class InMemorySvoyakRepository implements ISvoyakRepository {
  clock = 1_000_000;
  /** Names of the statements, in order. */
  calls: string[] = [];
  /** What each saveState returned, in order. */
  saves: boolean[] = [];
  /** Runs inside saveState before `from` is checked: another request's save. */
  beforeSave: (() => Promise<void>) | null = null;
  /** Runs in readForSettle once the rows are read, before they are returned. */
  afterSettleRead: (() => Promise<void>) | null = null;
  /** How many of the next createGame calls find their code taken. */
  takenCodes = 0;

  private games = new Map<string, StoredGame>();
  private packs: PackRecord[] = [];
  private clips: (ClipRecord & { ownerId: string; createdAt: number })[] = [];
  private seats: SeatRecord[] = [];
  private presses: (Press & { openingId: string })[] = [];
  private entries: (Entry & { askId: string })[] = [];
  private lastId = 0;

  async createPack({
    limit,
    ...input
  }: Omit<PackRecord, 'id'> & { limit: number }) {
    const own = this.packs.filter(({ ownerId }) => ownerId === input.ownerId);
    if (own.length >= limit) return null;
    const pack = structuredClone({ ...input, id: this.nextId('pack') });
    this.packs.unshift(pack);
    return structuredClone(pack);
  }

  async findPack(packId: string) {
    const pack = this.packs.find(({ id }) => id === packId);
    return pack ? structuredClone(pack) : null;
  }

  async listPacks(ownerId: string) {
    return structuredClone(this.packs.filter((p) => p.ownerId === ownerId));
  }

  async updatePack(input: PackRecord) {
    const index = this.packs.findIndex(
      ({ id, ownerId }) => id === input.id && ownerId === input.ownerId
    );
    if (index < 0) return 'notFound' as const;
    const isReady = ({ id }: { id: string }) =>
      this.clips.some((c) => c.id === id && c.packId === input.id && c.ready);
    if (!clipRefs(input.content).every(isReady)) return 'clipMissing' as const;
    this.packs[index] = structuredClone(input);
    return 'saved' as const;
  }

  async deletePack(packId: string, ownerId: string) {
    const pack = this.packs.find(
      (p) => p.id === packId && p.ownerId === ownerId
    );
    if (!pack) return false;
    this.packs = this.packs.filter((p) => p !== pack);
    this.clips = this.clips.filter((clip) => clip.packId !== packId);
    this.games.forEach((game) => {
      if (game.packId === packId) game.packId = null;
    });
    return true;
  }

  async addClip({
    maxClips,
    maxBytes,
    ...input
  }: Omit<ClipRecord, 'id' | 'ready'> & {
    ownerId: string;
    maxClips: number;
    maxBytes: number;
  }) {
    const own = this.clips.filter(({ ownerId }) => ownerId === input.ownerId);
    const used = own.reduce((sum, { bytes }) => sum + bytes, 0);
    if (own.length >= maxClips || used + input.bytes > maxBytes) return null;
    const id = this.nextId('clip');
    const clip = { ...input, id, ready: false, createdAt: this.clock };
    this.clips.push(clip);
    return toClip(clip);
  }

  async findClip(packId: string, clipId: string) {
    const clip = this.clips.find((c) => c.id === clipId && c.packId === packId);
    return clip ? toClip(clip) : null;
  }

  async listReadyClips(packId: string) {
    return this.clips.filter((c) => c.packId === packId && c.ready).map(toClip);
  }

  async clipBytes(ownerId: string) {
    return this.clips
      .filter((c) => c.ownerId === ownerId)
      .reduce((sum, { bytes }) => sum + bytes, 0);
  }

  async listUnfinishedClips(ownerId: string, before: Date) {
    return this.clips
      .filter(
        (c) =>
          c.ownerId === ownerId && !c.ready && c.createdAt < before.getTime()
      )
      .map(toClip);
  }

  async finishClip(clipId: string, bytes: number, since: Date) {
    const clip = this.clips.find(
      (c) => c.id === clipId && c.createdAt >= since.getTime()
    );
    if (clip) Object.assign(clip, { ready: true, bytes });
    return clip !== undefined;
  }

  async releaseClip(packId: string, clipId: string) {
    const pack = this.packs.find(({ id }) => id === packId);
    if (pack && clipRefs(pack.content).some(({ id }) => id === clipId)) {
      return false;
    }
    const clip = this.clips.find(({ id }) => id === clipId);
    // Before every date: this `clock` starts close to 1970
    if (clip) Object.assign(clip, { ready: false, createdAt: -Infinity });
    return true;
  }

  async deleteClips(clipIds: string[]) {
    this.clips = this.clips.filter(({ id }) => !clipIds.includes(id));
  }

  async createGame(input: {
    ownerId: string;
    packId?: string;
    joinCode: string;
    content: PackContent;
    state: GameState;
  }) {
    if (this.takenCodes > 0) {
      this.takenCodes -= 1;
      return null;
    }
    const { ownerId, packId = null, joinCode, content, state } = input;
    const id = this.nextId('game');
    this.games.set(
      id,
      structuredClone({
        id,
        packId,
        ownerId,
        joinCode,
        content,
        state,
        version: 0,
        kept: [],
      })
    );
    return this.read(id);
  }

  async findGame(gameId: string) {
    this.calls.push('findGame');
    return this.read(gameId);
  }

  async findGameByCode(joinCode: string) {
    const game = [...this.games.values()].find((g) => g.joinCode === joinCode);
    return game ? this.read(game.id) : null;
  }

  async listGames(ownerId: string) {
    return [...this.games.values()]
      .filter((game) => game.ownerId === ownerId)
      .flatMap((game) => this.read(game.id) ?? []);
  }

  async saveState(input: {
    gameId: string;
    from: number;
    state: GameState;
    keep?: GameState;
    content?: PackContent;
  }) {
    this.calls.push('saveState');
    await this.beforeSave?.();
    const game = this.games.get(input.gameId);
    const saved = game !== undefined && game.version === input.from;
    if (saved) {
      game.state = structuredClone(input.state);
      game.version += 1;
      if (input.keep) game.kept.push(structuredClone(input.keep));
      if (input.content) game.content = structuredClone(input.content);
    }
    this.saves.push(saved);
    return saved;
  }

  async undo(gameId: string, from: number) {
    const game = this.games.get(gameId);
    if (!game || game.version !== from) return false;
    const state = game.kept.pop();
    if (!state) return false;
    game.state = state;
    game.version += 1;
    return true;
  }

  async listSeats(gameId: string) {
    return structuredClone(this.seats.filter((s) => s.gameId === gameId));
  }

  async addSeat(input: {
    gameId: string;
    name: string;
    tokenHash: string;
    startScore: number;
  }) {
    const taken = this.seats.some(
      (seat) =>
        seat.gameId === input.gameId &&
        seatNameKey(seat.name) === seatNameKey(input.name)
    );
    if (taken) return 'taken';
    const seatIds = this.seats
      .filter(({ gameId }) => gameId === input.gameId)
      .map(({ id }) => id);
    const removed = this.games.get(input.gameId)?.state.removed ?? [];
    if (isGameFull(seatIds, removed)) return 'full';
    const seat: SeatRecord = {
      ...input,
      id: this.nextId('seat'),
      moveOpen: false,
      tested: false,
    };
    this.seats.push(seat);
    return structuredClone(seat);
  }

  async renameSeat(seatId: string, name: string) {
    const seat = this.requireSeat(seatId);
    const taken = this.seats.some(
      (other) =>
        other !== seat &&
        other.gameId === seat.gameId &&
        seatNameKey(other.name) === seatNameKey(name)
    );
    if (taken) return 'taken';
    seat.name = name;
    return 'renamed';
  }

  async setMoveOpen(seatId: string, open: boolean) {
    this.requireSeat(seatId).moveOpen = open;
  }

  async moveSeat(seatId: string, tokenHash: string) {
    const seat = this.requireSeat(seatId);
    if (!seat.moveOpen) return false;
    Object.assign(seat, { tokenHash, moveOpen: false, tested: false });
    return true;
  }

  async markTested(seatId: string) {
    this.calls.push('markTested');
    const seat = this.seats.find(({ id }) => id === seatId);
    if (!seat || seat.tested) return false;
    seat.tested = true;
    return true;
  }

  async readForPress(gameId: string, seatId: string) {
    this.calls.push('readForPress');
    const game = this.read(gameId);
    const seat = this.seats.find((s) => s.id === seatId && s.gameId === gameId);
    return game && seat ? { game, seat: structuredClone(seat) } : null;
  }

  async addPress(input: {
    gameId: string;
    seatId: string;
    openingId: string;
    reactionMs: number;
  }) {
    this.calls.push('addPress');
    const { openingId, seatId, reactionMs } = input;
    const repeated = this.presses.some(
      (press) => press.openingId === openingId && press.seatId === seatId
    );
    if (repeated) return;
    this.presses.push({
      id: this.nextId('press'),
      openingId,
      seatId,
      reactionMs,
      arrivedAt: this.clock,
    });
  }

  async readForSettle(gameId: string) {
    this.calls.push('readForSettle');
    const game = this.read(gameId);
    if (!game) return null;
    const opening = game.state.question?.opening;
    const presses = opening ? this.pressesOf(opening.id) : [];
    await this.afterSettleRead?.();
    return { game, presses };
  }

  async listPresses(openingId: string) {
    this.calls.push('listPresses');
    return { presses: this.pressesOf(openingId), now: this.clock };
  }

  async saveAnswer({
    gameId,
    ...entry
  }: Entry & { gameId: string; askId: string }) {
    const writing = this.games.get(gameId)?.state.question?.writing;
    if (!writing?.open || writing.askId !== entry.askId) return false;
    const isOther = ({ askId, seatId }: Entry & { askId: string }) =>
      askId !== entry.askId || seatId !== entry.seatId;
    this.entries = [...this.entries.filter(isOther), entry];
    return true;
  }

  async listEntries(askId: string) {
    this.calls.push('listEntries');
    return this.entries
      .filter((entry) => entry.askId === askId)
      .map(({ seatId, answer }) => ({ seatId, answer }));
  }

  private requireSeat(seatId: string): SeatRecord {
    const seat = this.seats.find(({ id }) => id === seatId);
    if (!seat) throw new Error(`no seat ${seatId}`);
    return seat;
  }

  private pressesOf(openingId: string): Press[] {
    return this.presses
      .filter((press) => press.openingId === openingId)
      .map(({ id, seatId, reactionMs, arrivedAt }) => ({
        id,
        seatId,
        reactionMs,
        arrivedAt,
      }));
  }

  private read(gameId: string): GameRecord | null {
    const game = this.games.get(gameId);
    if (!game) return null;
    const { kept, ...record } = structuredClone(game);
    return { ...record, canUndo: kept.length > 0, now: this.clock };
  }

  private nextId(prefix: string): string {
    this.lastId += 1;
    return `${prefix}-${this.lastId}`;
  }
}
