import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initialState, type GameState } from '@domain/svoyak/state';
import { Prisma } from '@infrastructure/database/prisma/generated-client';
import { PrismaSvoyakRepository } from '@infrastructure/repositories/prisma-svoyak.repository';
import { makePack } from '../../domain/svoyak/fixtures';

const db = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
  svoyakGame: { create: vi.fn(), updateMany: vi.fn() },
  svoyakHistory: { create: vi.fn(), findFirst: vi.fn(), delete: vi.fn() },
  svoyakSeat: { create: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
  svoyakPress: { createMany: vi.fn() },
}));

vi.mock('@infrastructure/database/prisma/client', () => ({ prisma: db }));

const repository = new PrismaSvoyakRepository();
const board: GameState = { ...initialState, phase: 'board' };
const content = makePack();

const gameRow = {
  id: 'game-1',
  ownerId: 'owner-1',
  joinCode: 'ABCD',
  content,
  state: board,
  version: 4,
  canUndo: true,
  now: 1_000_000,
};
const seatRow = {
  id: 'seat-1',
  gameId: 'game-1',
  name: 'Аня',
  nameKey: 'аня',
  tokenHash: 'hash',
  moveOpen: false,
  testedAt: null,
  joinedAt: new Date(),
};
const seat = {
  id: 'seat-1',
  gameId: 'game-1',
  name: 'Аня',
  tokenHash: 'hash',
  moveOpen: false,
  tested: false,
};

const knownError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('refused', {
    code,
    clientVersion: 'test',
  });

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation((run: (tx: typeof db) => unknown) =>
    run(db)
  );
});

describe('games', () => {
  it('createGame returns the stored game, or null when the code is taken', async () => {
    const input = {
      ownerId: 'owner-1',
      joinCode: 'ABCD',
      content,
      state: board,
    };
    db.svoyakGame.create.mockResolvedValueOnce({ id: 'game-1' });
    db.$queryRaw.mockResolvedValueOnce([gameRow]);
    expect(await repository.createGame(input)).toEqual(gameRow);

    db.svoyakGame.create.mockRejectedValueOnce(knownError('P2002'));
    expect(await repository.createGame(input)).toBeNull();

    db.svoyakGame.create.mockRejectedValueOnce(knownError('P2003'));
    await expect(repository.createGame(input)).rejects.toThrow('refused');
  });

  it('findGame returns null when there is none', async () => {
    db.$queryRaw.mockResolvedValueOnce([]);
    expect(await repository.findGame('nope')).toBeNull();
  });
});

describe('saveState', () => {
  const input = { gameId: 'game-1', from: 4, state: board, keep: initialState };

  it('changes only the version it was based on, and keeps the old state', async () => {
    db.svoyakGame.updateMany.mockResolvedValueOnce({ count: 1 });

    expect(await repository.saveState(input)).toBe(true);

    expect(db.svoyakGame.updateMany).toHaveBeenCalledWith({
      where: { id: 'game-1', version: 4 },
      data: { state: board, version: 5 },
    });
    expect(db.svoyakHistory.create).toHaveBeenCalledWith({
      data: { gameId: 'game-1', version: 4, state: initialState },
    });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });

  it('returns false when stale, without writing history', async () => {
    db.svoyakGame.updateMany.mockResolvedValueOnce({ count: 0 });

    expect(await repository.saveState(input)).toBe(false);
    expect(db.svoyakHistory.create).not.toHaveBeenCalled();
  });

  it('is a single update, with no transaction, without `keep`', async () => {
    db.svoyakGame.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const save = { gameId: 'game-1', from: 4, state: board };

    expect(await repository.saveState(save)).toBe(true);
    expect(await repository.saveState(save)).toBe(false);

    expect(db.svoyakGame.updateMany).toHaveBeenCalledWith({
      where: { id: 'game-1', version: 4 },
      data: { state: board, version: 5 },
    });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('writes no history without `keep`, and the content when given', async () => {
    db.svoyakGame.updateMany.mockResolvedValueOnce({ count: 1 });

    await repository.saveState({
      gameId: 'game-1',
      from: 4,
      state: board,
      content,
    });

    expect(db.svoyakGame.updateMany).toHaveBeenCalledWith({
      where: { id: 'game-1', version: 4 },
      data: { state: board, version: 5, content },
    });
    expect(db.svoyakHistory.create).not.toHaveBeenCalled();
  });
});

describe('undo', () => {
  const kept = { id: 'kept-1', gameId: 'game-1', version: 3, state: board };

  it('restores the newest kept state at version + 1 and deletes that row', async () => {
    db.svoyakHistory.findFirst.mockResolvedValueOnce(kept);
    db.svoyakGame.updateMany.mockResolvedValueOnce({ count: 1 });

    expect(await repository.undo('game-1', 7)).toBe(true);

    expect(db.svoyakHistory.findFirst).toHaveBeenCalledWith({
      where: { gameId: 'game-1' },
      orderBy: { version: 'desc' },
    });
    expect(db.svoyakGame.updateMany).toHaveBeenCalledWith({
      where: { id: 'game-1', version: 7 },
      data: { state: board, version: 8 },
    });
    expect(db.svoyakHistory.delete).toHaveBeenCalledWith({
      where: { id: 'kept-1' },
    });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });

  it('changes nothing when stale', async () => {
    db.svoyakHistory.findFirst.mockResolvedValueOnce(kept);
    db.svoyakGame.updateMany.mockResolvedValueOnce({ count: 0 });

    expect(await repository.undo('game-1', 6)).toBe(false);
    expect(db.svoyakHistory.delete).not.toHaveBeenCalled();
  });

  it('changes nothing when nothing is kept', async () => {
    db.svoyakHistory.findFirst.mockResolvedValueOnce(null);

    expect(await repository.undo('game-1', 0)).toBe(false);
    expect(db.svoyakGame.updateMany).not.toHaveBeenCalled();
  });
});

describe('seats', () => {
  /** The stored seats, and which of them were removed. */
  const withSeats = (count: number, removed: string[] = []) => {
    db.$queryRaw.mockResolvedValueOnce([{ removed }]);
    db.svoyakSeat.findMany.mockResolvedValueOnce(
      Array.from({ length: count }, (_, i) => ({ id: `s${i}` }))
    );
  };

  it('addSeat stores the name key and hides it from the record', async () => {
    withSeats(29);
    db.svoyakSeat.create.mockResolvedValueOnce(seatRow);

    const added = await repository.addSeat({
      gameId: 'game-1',
      name: 'Аня',
      tokenHash: 'hash',
    });

    expect(added).toEqual(seat);
    expect(db.svoyakSeat.create).toHaveBeenCalledWith({
      data: {
        gameId: 'game-1',
        name: 'Аня',
        nameKey: 'аня',
        tokenHash: 'hash',
      },
    });
  });

  it('addSeat counts under a lock on the game, without removed seats', async () => {
    const input = { gameId: 'game-1', name: 'Аня', tokenHash: 'hash' };
    withSeats(30);
    expect(await repository.addSeat(input)).toBe('full');
    expect(db.svoyakSeat.create).not.toHaveBeenCalled();
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.$queryRaw.mock.calls[0][0].join('?')).toContain('FOR UPDATE');

    withSeats(30, ['s7']);
    db.svoyakSeat.create.mockResolvedValueOnce(seatRow);
    expect(await repository.addSeat(input)).toEqual(seat);
  });

  it('addSeat says when a name is taken and passes other errors on', async () => {
    const input = { gameId: 'game-1', name: 'Аня', tokenHash: 'hash' };
    withSeats(1);
    db.svoyakSeat.create.mockRejectedValueOnce(knownError('P2002'));
    expect(await repository.addSeat(input)).toBe('taken');

    withSeats(1);
    db.svoyakSeat.create.mockRejectedValueOnce(knownError('P2003'));
    await expect(repository.addSeat(input)).rejects.toThrow('refused');
  });

  it('listSeats keeps the join order', async () => {
    db.svoyakSeat.findMany.mockResolvedValueOnce([
      { ...seatRow, testedAt: new Date() },
    ]);

    expect(await repository.listSeats('game-1')).toEqual([
      { ...seat, tested: true },
    ]);
    expect(db.svoyakSeat.findMany).toHaveBeenCalledWith({
      where: { gameId: 'game-1' },
      orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
    });
  });
});

describe('presses', () => {
  it('readForPress runs one query for the game and the seat', async () => {
    db.$queryRaw.mockResolvedValueOnce([
      {
        ...gameRow,
        seatId: 'seat-1',
        seatName: 'Аня',
        tokenHash: 'hash',
        moveOpen: false,
        tested: false,
      },
    ]);

    const read = await repository.readForPress('game-1', 'seat-1');

    expect(read).toEqual({ game: gameRow, seat });
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    expect(db.svoyakSeat.findMany).not.toHaveBeenCalled();
  });

  it('readForPress returns null when either is missing', async () => {
    db.$queryRaw.mockResolvedValueOnce([]);
    expect(await repository.readForPress('game-1', 'nope')).toBeNull();
  });

  it('addPress skips a repeat and leaves the time to the database', async () => {
    const press = {
      gameId: 'game-1',
      seatId: 'seat-1',
      openingId: 'opening-1',
      reactionMs: 300,
    };

    await repository.addPress(press);

    // Exactly these fields: `arrivedAt` comes from the column's default
    expect(db.svoyakPress.createMany).toHaveBeenCalledWith({
      data: [press],
      skipDuplicates: true,
    });
  });

  it('readForSettle runs one query for the game and its presses', async () => {
    const presses = [
      { id: 'p-1', seatId: 'seat-1', reactionMs: 300, arrivedAt: 1_000_000 },
    ];
    db.$queryRaw.mockResolvedValueOnce([{ ...gameRow, presses }]);

    expect(await repository.readForSettle('game-1')).toEqual({
      game: gameRow,
      presses,
    });
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);

    db.$queryRaw.mockResolvedValueOnce([]);
    expect(await repository.readForSettle('nope')).toBeNull();
  });

  it('listPresses returns epoch ms', async () => {
    db.$queryRaw.mockResolvedValueOnce([
      {
        now: 1_000_450,
        id: 'press-1',
        seatId: 'seat-1',
        reactionMs: 300,
        arrivedAt: 1_000_000,
      },
    ]);

    expect(await repository.listPresses('opening-1')).toEqual({
      presses: [
        {
          id: 'press-1',
          seatId: 'seat-1',
          reactionMs: 300,
          arrivedAt: 1_000_000,
        },
      ],
      now: 1_000_450,
    });
  });

  it('listPresses returns the clock when there are no presses', async () => {
    db.$queryRaw.mockResolvedValueOnce([
      {
        now: 1_000_450,
        id: null,
        seatId: null,
        reactionMs: null,
        arrivedAt: null,
      },
    ]);

    expect(await repository.listPresses('opening-1')).toEqual({
      presses: [],
      now: 1_000_450,
    });
  });
});

describe('markTested', () => {
  it.each([
    [1, true],
    [0, false],
  ])('changes %d untested seats: %s', async (count, marked) => {
    db.svoyakSeat.updateMany.mockResolvedValueOnce({ count });

    expect(await repository.markTested('seat-1')).toBe(marked);

    expect(db.svoyakSeat.updateMany).toHaveBeenCalledWith({
      where: { id: 'seat-1', testedAt: null },
      data: { testedAt: expect.any(Date) },
    });
  });
});
