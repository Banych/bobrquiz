import {
  seatNameKey,
  type ClipRecord,
  type GameRecord,
  type ISvoyakRepository,
  type PackRecord,
  type SeatRecord,
} from '@domain/repositories/svoyak-repository';
import type { Press } from '@domain/svoyak/buzzer';
import { clipRefs, type ClipContentType } from '@domain/svoyak/clip';
import type { PackContent } from '@domain/svoyak/pack';
import { isGameFull, type GameState } from '@domain/svoyak/state';
import type { Entry } from '@domain/svoyak/writing';
import { prisma } from '@infrastructure/database/prisma/client';
import {
  Prisma,
  type SvoyakClip,
  type SvoyakPack,
  type SvoyakSeat,
} from '@infrastructure/database/prisma/generated-client';

type PressReadRow = GameRecord & {
  seatId: string;
  seatName: string;
  tokenHash: string;
  moveOpen: boolean;
  tested: boolean;
  startScore: number;
};

type SettleReadRow = GameRecord & { presses: Press[] };

/** A LEFT JOIN from the clock: one row with nulls when there are no presses. */
type PressRow = { now: number } & (Press | { [K in keyof Press]: null });

/**
 * The game's columns, read together with the database's clock. Raw SQL,
 * because Prisma's query builder cannot select `clock_timestamp()`.
 */
const gameColumns = Prisma.sql`
  g."id", g."packId", g."ownerId", g."joinCode", g."content", g."state", g."version",
  EXISTS (
    SELECT 1 FROM "svoyak_history" h WHERE h."gameId" = g."id"
  ) AS "canUndo",
  round(extract(epoch FROM clock_timestamp()) * 1000)::float8 AS "now"`;

/**
 * When every phone presses at once, a host's action queues behind them for a
 * pool of 2. Prisma gives up after 2 s by default.
 */
const TRANSACTION = { maxWait: 5_000 };

const isTaken = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

const toSeat = (row: SvoyakSeat): SeatRecord => ({
  id: row.id,
  gameId: row.gameId,
  name: row.name,
  tokenHash: row.tokenHash,
  moveOpen: row.moveOpen,
  tested: row.testedAt !== null,
  startScore: row.startScore,
});

const toPack = (row: SvoyakPack): PackRecord => ({
  id: row.id,
  ownerId: row.ownerId,
  title: row.title,
  // Written by this repository only
  content: row.content as PackContent,
});

const toClip = (row: SvoyakClip): ClipRecord => ({
  id: row.id,
  packId: row.packId,
  path: row.path,
  // Written by this repository only
  contentType: row.contentType as ClipContentType,
  bytes: row.bytes,
  name: row.originalName,
  ready: row.ready,
});

const clipIdsIn = (content: PackContent): string[] => [
  ...new Set(clipRefs(content).map(({ id }) => id)),
];

export class PrismaSvoyakRepository implements ISvoyakRepository {
  async createPack({
    limit,
    ...data
  }: {
    ownerId: string;
    title: string;
    content: PackContent;
    limit: number;
  }): Promise<PackRecord | null> {
    const { ownerId } = data;
    return prisma.$transaction(async (tx) => {
      // There is no row to lock before the first pack
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtext(${`svoyak-packs:${ownerId}`}))`;
      const count = await tx.svoyakPack.count({ where: { ownerId } });
      if (count >= limit) return null;
      return toPack(await tx.svoyakPack.create({ data }));
    }, TRANSACTION);
  }

  async findPack(packId: string): Promise<PackRecord | null> {
    const pack = await prisma.svoyakPack.findUnique({ where: { id: packId } });
    return pack && toPack(pack);
  }

  async listPacks(ownerId: string): Promise<PackRecord[]> {
    const packs = await prisma.svoyakPack.findMany({
      where: { ownerId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    return packs.map(toPack);
  }

  async updatePack({
    id,
    ownerId,
    title,
    content,
  }: PackRecord): Promise<'saved' | 'notFound' | 'clipMissing'> {
    const clipIds = clipIdsIn(content);
    return prisma.$transaction(async (tx) => {
      const [pack] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "svoyak_packs"
        WHERE "id" = ${id} AND "ownerId" = ${ownerId}::uuid FOR UPDATE`;
      if (!pack) return 'notFound';
      if (clipIds.length > 0) {
        const ready = await tx.svoyakClip.count({
          where: { packId: id, ready: true, id: { in: clipIds } },
        });
        if (ready < clipIds.length) return 'clipMissing';
      }
      await tx.svoyakPack.updateMany({
        where: { id, ownerId },
        data: { title, content },
      });
      return 'saved';
    }, TRANSACTION);
  }

  async deletePack(packId: string, ownerId: string): Promise<boolean> {
    const { count } = await prisma.svoyakPack.deleteMany({
      where: { id: packId, ownerId },
    });
    return count > 0;
  }

  async addClip({
    ownerId,
    maxClips,
    maxBytes,
    name,
    ...data
  }: Omit<ClipRecord, 'id' | 'ready'> & {
    ownerId: string;
    maxClips: number;
    maxBytes: number;
  }): Promise<ClipRecord | null> {
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtext(${`svoyak-clips:${ownerId}`}))`;
      const { _count, _sum } = await tx.svoyakClip.aggregate({
        where: { pack: { ownerId } },
        _count: true,
        _sum: { bytes: true },
      });
      const isFull =
        _count >= maxClips || (_sum.bytes ?? 0) + data.bytes > maxBytes;
      if (isFull) return null;
      return toClip(
        await tx.svoyakClip.create({ data: { ...data, originalName: name } })
      );
    }, TRANSACTION);
  }

  async findClip(packId: string, clipId: string): Promise<ClipRecord | null> {
    const clip = await prisma.svoyakClip.findFirst({
      where: { id: clipId, packId },
    });
    return clip && toClip(clip);
  }

  async listReadyClips(packId: string): Promise<ClipRecord[]> {
    const clips = await prisma.svoyakClip.findMany({
      where: { packId, ready: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return clips.map(toClip);
  }

  async clipBytes(ownerId: string): Promise<number> {
    const { _sum } = await prisma.svoyakClip.aggregate({
      where: { pack: { ownerId } },
      _sum: { bytes: true },
    });
    return _sum.bytes ?? 0;
  }

  async listUnfinishedClips(
    ownerId: string,
    before: Date
  ): Promise<ClipRecord[]> {
    const clips = await prisma.svoyakClip.findMany({
      where: { pack: { ownerId }, ready: false, createdAt: { lt: before } },
    });
    return clips.map(toClip);
  }

  async finishClip(
    clipId: string,
    bytes: number,
    since: Date
  ): Promise<boolean> {
    const { count } = await prisma.svoyakClip.updateMany({
      where: { id: clipId, createdAt: { gte: since } },
      data: { ready: true, bytes },
    });
    return count > 0;
  }

  async releaseClip(packId: string, clipId: string): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const [pack] = await tx.$queryRaw<{ content: PackContent }[]>`
        SELECT "content" FROM "svoyak_packs"
        WHERE "id" = ${packId} FOR UPDATE`;
      if (pack && clipIdsIn(pack.content).includes(clipId)) return false;
      await tx.svoyakClip.updateMany({
        where: { id: clipId, packId },
        // Older than any `since`, so a check that still runs cannot finish it
        data: { ready: false, createdAt: new Date(0) },
      });
      return true;
    }, TRANSACTION);
  }

  async deleteClips(clipIds: string[]): Promise<void> {
    await prisma.svoyakClip.deleteMany({ where: { id: { in: clipIds } } });
  }

  async createGame(input: {
    ownerId: string;
    packId?: string;
    joinCode: string;
    content: PackContent;
    state: GameState;
  }): Promise<GameRecord | null> {
    try {
      const { id } = await prisma.svoyakGame.create({
        data: input,
        select: { id: true },
      });
      return await this.findGame(id);
    } catch (error) {
      if (isTaken(error)) return null;
      throw error;
    }
  }

  async findGame(gameId: string): Promise<GameRecord | null> {
    const [game] = await prisma.$queryRaw<GameRecord[]>`
      SELECT ${gameColumns} FROM "svoyak_games" g WHERE g."id" = ${gameId}`;
    return game ?? null;
  }

  async findGameByCode(joinCode: string): Promise<GameRecord | null> {
    const [game] = await prisma.$queryRaw<GameRecord[]>`
      SELECT ${gameColumns} FROM "svoyak_games" g
      WHERE g."joinCode" = ${joinCode}`;
    return game ?? null;
  }

  async listGames(ownerId: string): Promise<GameRecord[]> {
    return prisma.$queryRaw<GameRecord[]>`
      SELECT ${gameColumns} FROM "svoyak_games" g
      WHERE g."ownerId" = ${ownerId}::uuid
      ORDER BY g."createdAt" DESC, g."id"`;
  }

  async saveState({
    gameId,
    from,
    state,
    keep,
    content,
  }: {
    gameId: string;
    from: number;
    state: GameState;
    keep?: GameState;
    content?: PackContent;
  }): Promise<boolean> {
    const change = {
      where: { id: gameId, version: from },
      data: { state, version: from + 1, ...(content && { content }) },
    };
    // One statement is enough here, and a winner is waited for
    if (!keep) {
      const { count } = await prisma.svoyakGame.updateMany(change);
      return count > 0;
    }
    return prisma.$transaction(async (tx) => {
      const { count } = await tx.svoyakGame.updateMany(change);
      if (count === 0) return false;
      await tx.svoyakHistory.create({
        data: { gameId, version: from, state: keep },
      });
      return true;
    }, TRANSACTION);
  }

  async undo(gameId: string, from: number): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const kept = await tx.svoyakHistory.findFirst({
        where: { gameId },
        orderBy: { version: 'desc' },
      });
      if (!kept) return false;
      // Every save changes the version, so when this matches, `kept` is still
      // the newest row
      const { count } = await tx.svoyakGame.updateMany({
        where: { id: gameId, version: from },
        data: {
          state: kept.state as Prisma.InputJsonValue,
          version: from + 1,
        },
      });
      if (count === 0) return false;
      await tx.svoyakHistory.delete({ where: { id: kept.id } });
      return true;
    }, TRANSACTION);
  }

  async listSeats(gameId: string): Promise<SeatRecord[]> {
    const seats = await prisma.svoyakSeat.findMany({
      where: { gameId },
      orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
    });
    return seats.map(toSeat);
  }

  async addSeat(input: {
    gameId: string;
    name: string;
    tokenHash: string;
    startScore: number;
  }): Promise<SeatRecord | 'taken' | 'full'> {
    const { gameId } = input;
    try {
      return await prisma.$transaction(async (tx) => {
        // The lock makes the joins of one game count one after another
        const [game] = await tx.$queryRaw<{ removed: string[] }[]>`
          SELECT "state" -> 'removed' AS "removed" FROM "svoyak_games"
          WHERE "id" = ${gameId} FOR UPDATE`;
        const seats = await tx.svoyakSeat.findMany({
          where: { gameId },
          select: { id: true },
        });
        const seatIds = seats.map(({ id }) => id);
        if (isGameFull(seatIds, game?.removed ?? [])) return 'full';
        return toSeat(
          await tx.svoyakSeat.create({
            data: { ...input, nameKey: seatNameKey(input.name) },
          })
        );
      }, TRANSACTION);
    } catch (error) {
      if (isTaken(error)) return 'taken';
      throw error;
    }
  }

  async renameSeat(seatId: string, name: string): Promise<'renamed' | 'taken'> {
    try {
      await prisma.svoyakSeat.update({
        where: { id: seatId },
        data: { name, nameKey: seatNameKey(name) },
      });
      return 'renamed';
    } catch (error) {
      if (isTaken(error)) return 'taken';
      throw error;
    }
  }

  async setMoveOpen(seatId: string, open: boolean): Promise<void> {
    await prisma.svoyakSeat.update({
      where: { id: seatId },
      data: { moveOpen: open },
    });
  }

  async moveSeat(seatId: string, tokenHash: string): Promise<boolean> {
    // One statement: of two phones at once, one gets the seat
    const { count } = await prisma.svoyakSeat.updateMany({
      where: { id: seatId, moveOpen: true },
      // The new phone has not been tried in the lobby yet
      data: { tokenHash, moveOpen: false, testedAt: null },
    });
    return count > 0;
  }

  async markTested(seatId: string): Promise<boolean> {
    const { count } = await prisma.svoyakSeat.updateMany({
      where: { id: seatId, testedAt: null },
      data: { testedAt: new Date() },
    });
    return count > 0;
  }

  async readForPress(
    gameId: string,
    seatId: string
  ): Promise<{ game: GameRecord; seat: SeatRecord } | null> {
    const [row] = await prisma.$queryRaw<PressReadRow[]>`
      SELECT ${gameColumns},
        s."id" AS "seatId", s."name" AS "seatName", s."tokenHash",
        s."moveOpen", s."testedAt" IS NOT NULL AS "tested", s."startScore"
      FROM "svoyak_games" g
      JOIN "svoyak_seats" s ON s."gameId" = g."id"
      WHERE g."id" = ${gameId} AND s."id" = ${seatId}`;
    if (!row) return null;
    const {
      seatId: id,
      seatName: name,
      tokenHash,
      moveOpen,
      tested,
      startScore,
      ...game
    } = row;
    return {
      game,
      seat: { id, gameId, name, tokenHash, moveOpen, tested, startScore },
    };
  }

  async addPress(input: {
    gameId: string;
    seatId: string;
    openingId: string;
    reactionMs: number;
  }): Promise<void> {
    // `arrivedAt` is left to the column's default, the database's clock
    await prisma.svoyakPress.createMany({
      data: [input],
      skipDuplicates: true,
    });
  }

  async readForSettle(
    gameId: string
  ): Promise<{ game: GameRecord; presses: Press[] } | null> {
    const [row] = await prisma.$queryRaw<SettleReadRow[]>`
      SELECT ${gameColumns},
        COALESCE((
          SELECT json_agg(
            json_build_object(
              'id', p."id",
              'seatId', p."seatId",
              'reactionMs', p."reactionMs",
              'arrivedAt',
              round(extract(epoch FROM p."arrivedAt") * 1000)::float8
            ) ORDER BY p."arrivedAt", p."id"
          )
          FROM "svoyak_presses" p
          WHERE p."openingId" = g."state" #>> '{question,opening,id}'
        ), '[]'::json) AS "presses"
      FROM "svoyak_games" g WHERE g."id" = ${gameId}`;
    if (!row) return null;
    const { presses, ...game } = row;
    return { game, presses };
  }

  async listPresses(
    openingId: string
  ): Promise<{ presses: Press[]; now: number }> {
    const rows = await prisma.$queryRaw<PressRow[]>`
      SELECT
        round(extract(epoch FROM clock.at) * 1000)::float8 AS "now",
        p."id", p."seatId", p."reactionMs",
        round(extract(epoch FROM p."arrivedAt") * 1000)::float8 AS "arrivedAt"
      FROM (SELECT clock_timestamp() AS at) clock
      LEFT JOIN "svoyak_presses" p ON p."openingId" = ${openingId}
      ORDER BY p."arrivedAt", p."id"`;
    return {
      now: rows[0].now,
      presses: rows.flatMap((row) => {
        if (row.id === null) return [];
        const { id, seatId, reactionMs, arrivedAt } = row;
        return [{ id, seatId, reactionMs, arrivedAt }];
      }),
    };
  }

  async saveAnswer({
    gameId,
    seatId,
    askId,
    answer,
  }: {
    gameId: string;
    seatId: string;
    askId: string;
    answer: string;
  }): Promise<boolean> {
    // The lock waits for a close that is being saved, then looks at the new
    // state; a close waits for the answers that were first
    const count = await prisma.$executeRaw`
      INSERT INTO "svoyak_entries" ("id", "askId", "gameId", "seatId", "answer")
      SELECT gen_random_uuid()::text, ${askId}::text, g."id", s."id", ${answer}::text
      FROM "svoyak_games" g
      JOIN "svoyak_seats" s ON s."gameId" = g."id"
      WHERE g."id" = ${gameId} AND s."id" = ${seatId}
        AND g."state" #>> '{question,writing,askId}' = ${askId}
        AND g."state" #>> '{question,writing,open}' = 'true'
      FOR SHARE OF g
      ON CONFLICT ("askId", "seatId") DO UPDATE SET "answer" = EXCLUDED."answer"`;
    return count > 0;
  }

  async listEntries(askId: string): Promise<Entry[]> {
    const entries = await prisma.svoyakEntry.findMany({
      where: { askId },
      select: { seatId: true, answer: true },
    });
    return entries.map(({ seatId, answer }) => ({
      seatId,
      answer: answer ?? '',
    }));
  }
}
