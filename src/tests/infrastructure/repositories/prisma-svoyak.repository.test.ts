import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initialState, type GameState } from '@domain/svoyak/state';
import { Prisma } from '@infrastructure/database/prisma/generated-client';
import { PrismaSvoyakRepository } from '@infrastructure/repositories/prisma-svoyak.repository';
import { makePack } from '../../domain/svoyak/fixtures';

const db = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
  $executeRaw: vi.fn(),
  svoyakPack: {
    count: vi.fn(),
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  svoyakClip: {
    count: vi.fn(),
    aggregate: vi.fn(),
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  svoyakGame: { create: vi.fn(), updateMany: vi.fn() },
  svoyakHistory: { create: vi.fn(), findFirst: vi.fn(), delete: vi.fn() },
  svoyakSeat: {
    create: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  svoyakPress: { createMany: vi.fn() },
  svoyakEntry: { findMany: vi.fn() },
}));

vi.mock('@infrastructure/database/prisma/client', () => ({ prisma: db }));

const repository = new PrismaSvoyakRepository();
const board: GameState = { ...initialState, phase: 'board' };
const content = makePack();

const gameRow = {
  id: 'game-1',
  packId: null,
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
  startScore: -100,
};
const seat = {
  id: 'seat-1',
  gameId: 'game-1',
  name: 'Аня',
  tokenHash: 'hash',
  moveOpen: false,
  tested: false,
  startScore: -100,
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

describe('packs', () => {
  const data = { ownerId: 'owner-1', title: 'Pack', content };
  const pack = { ...data, id: 'p1' };
  const row = { ...pack, createdAt: new Date(), updatedAt: new Date() };

  it('createPack counts under a lock of the owner', async () => {
    db.svoyakPack.count.mockResolvedValueOnce(49);
    db.svoyakPack.create.mockResolvedValueOnce(row);
    expect(await repository.createPack({ ...data, limit: 50 })).toEqual(pack);
    expect(db.svoyakPack.create).toHaveBeenCalledWith({ data });
    expect(db.$executeRaw.mock.calls[0][0].join('?')).toContain(
      'pg_advisory_xact_lock'
    );
    expect(db.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      db.svoyakPack.count.mock.invocationCallOrder[0]
    );

    db.svoyakPack.count.mockResolvedValueOnce(50);
    expect(await repository.createPack({ ...data, limit: 50 })).toBeNull();
    expect(db.svoyakPack.create).toHaveBeenCalledTimes(1);
  });

  it('findPack and listPacks give the fields of a pack only', async () => {
    db.svoyakPack.findUnique.mockResolvedValueOnce(row);
    expect(await repository.findPack('p1')).toEqual(pack);
    db.svoyakPack.findUnique.mockResolvedValueOnce(null);
    expect(await repository.findPack('nope')).toBeNull();

    db.svoyakPack.findMany.mockResolvedValueOnce([row]);
    expect(await repository.listPacks('owner-1')).toEqual([pack]);
    expect(db.svoyakPack.findMany.mock.calls[0][0].where).toEqual({
      ownerId: 'owner-1',
    });
  });

  /** The lock finds the pack, with its stored content. */
  const locked = (stored = content) =>
    db.$queryRaw.mockResolvedValueOnce([{ content: stored }]);
  const withClips = () => {
    const pack = makePack();
    const [first, second] = pack.rounds[0].themes[0].cells;
    Object.assign(first, { clip: { id: 'c1' }, answerClip: { id: 'c2' } });
    // The same file twice is one row
    Object.assign(second, { clip: { id: 'c1', from: 3 } });
    return pack;
  };

  it('updatePack saves for the owner, under a lock on the pack', async () => {
    locked();
    expect(await repository.updatePack(pack)).toBe('saved');
    const [sql, ...values] = db.$queryRaw.mock.calls[0];
    expect(sql.join('?')).toContain('FOR UPDATE');
    expect(values).toEqual(['p1', 'owner-1']);
    expect(db.svoyakPack.updateMany).toHaveBeenCalledWith({
      where: { id: 'p1', ownerId: 'owner-1' },
      data: { title: 'Pack', content },
    });
    expect(db.svoyakClip.aggregate).not.toHaveBeenCalled();

    db.$queryRaw.mockResolvedValueOnce([]);
    expect(await repository.updatePack(pack)).toBe('notFound');
    expect(db.svoyakPack.updateMany).toHaveBeenCalledTimes(1);
  });

  it('updatePack looks at the clips after the lock, and saves with all of them', async () => {
    const input = { ...pack, content: withClips() };
    locked();
    db.svoyakClip.count.mockResolvedValueOnce(2);
    expect(await repository.updatePack(input)).toBe('saved');
    expect(db.svoyakClip.count).toHaveBeenCalledWith({
      where: { packId: 'p1', ready: true, id: { in: ['c1', 'c2'] } },
    });
    expect(db.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      db.svoyakClip.count.mock.invocationCallOrder[0]
    );

    locked();
    db.svoyakClip.count.mockResolvedValueOnce(1);
    expect(await repository.updatePack(input)).toBe('clipMissing');
    expect(db.svoyakPack.updateMany).toHaveBeenCalledTimes(1);
  });

  it('releaseClip makes a clip unusable, unless the saved pack uses it', async () => {
    locked();
    expect(await repository.releaseClip('p1', 'c1')).toBe(true);
    expect(db.$queryRaw.mock.calls[0][0].join('?')).toContain('FOR UPDATE');
    expect(db.svoyakClip.updateMany).toHaveBeenCalledWith({
      where: { id: 'c1', packId: 'p1' },
      data: { ready: false, createdAt: new Date(0) },
    });

    locked(withClips());
    expect(await repository.releaseClip('p1', 'c2')).toBe(false);
    expect(db.svoyakClip.updateMany).toHaveBeenCalledTimes(1);
  });

  it.each([
    [1, true],
    [0, false],
  ])('deletes for the owner: %d is %s', async (count, done) => {
    const where = { id: 'p1', ownerId: 'owner-1' };
    db.svoyakPack.deleteMany.mockResolvedValueOnce({ count });
    expect(await repository.deletePack('p1', 'owner-1')).toBe(done);
    expect(db.svoyakPack.deleteMany).toHaveBeenCalledWith({ where });
  });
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
      startScore: -100,
    });

    expect(added).toEqual(seat);
    expect(db.svoyakSeat.create).toHaveBeenCalledWith({
      data: {
        gameId: 'game-1',
        name: 'Аня',
        nameKey: 'аня',
        tokenHash: 'hash',
        startScore: -100,
      },
    });
  });

  it('addSeat counts under a lock on the game, without removed seats', async () => {
    const input = {
      gameId: 'game-1',
      name: 'Аня',
      tokenHash: 'hash',
      startScore: -100,
    };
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
    const input = {
      gameId: 'game-1',
      name: 'Аня',
      tokenHash: 'hash',
      startScore: -100,
    };
    withSeats(1);
    db.svoyakSeat.create.mockRejectedValueOnce(knownError('P2002'));
    expect(await repository.addSeat(input)).toBe('taken');

    withSeats(1);
    db.svoyakSeat.create.mockRejectedValueOnce(knownError('P2003'));
    await expect(repository.addSeat(input)).rejects.toThrow('refused');
  });

  it('renameSeat changes the key too, and says when a name is taken', async () => {
    db.svoyakSeat.update.mockResolvedValueOnce(seatRow);
    expect(await repository.renameSeat('seat-1', 'Лена')).toBe('renamed');
    expect(db.svoyakSeat.update).toHaveBeenCalledWith({
      where: { id: 'seat-1' },
      data: { name: 'Лена', nameKey: 'лена' },
    });
    db.svoyakSeat.update.mockRejectedValueOnce(knownError('P2002'));
    expect(await repository.renameSeat('seat-1', 'Лена')).toBe('taken');
    db.svoyakSeat.update.mockRejectedValueOnce(knownError('P2025'));
    await expect(repository.renameSeat('seat-1', 'Лена')).rejects.toThrow();
  });

  it('moveSeat changes the token only while the move is open', async () => {
    await repository.setMoveOpen('seat-1', true);
    expect(db.svoyakSeat.update).toHaveBeenCalledWith({
      where: { id: 'seat-1' },
      data: { moveOpen: true },
    });
    db.svoyakSeat.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    expect(await repository.moveSeat('seat-1', 'new')).toBe(true);
    expect(await repository.moveSeat('seat-1', 'newer')).toBe(false);
    expect(db.svoyakSeat.updateMany).toHaveBeenCalledWith({
      where: { id: 'seat-1', moveOpen: true },
      data: { tokenHash: 'new', moveOpen: false, testedAt: null },
    });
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
        startScore: -100,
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

  it('saveAnswer stores it only while the game takes answers, under a lock', async () => {
    const input = {
      gameId: 'game-1',
      seatId: 'seat-1',
      askId: 'ask-1',
      answer: 'Плотина',
    };
    db.$executeRaw.mockResolvedValueOnce(1);
    expect(await repository.saveAnswer(input)).toBe(true);
    const [sql, ...values] = db.$executeRaw.mock.calls[0];
    expect(sql.join('?')).toContain("'{question,writing,open}' = 'true'");
    expect(sql.join('?')).toContain('FOR SHARE OF g');
    expect(values).toEqual(['ask-1', 'Плотина', 'game-1', 'seat-1', 'ask-1']);

    db.$executeRaw.mockResolvedValueOnce(0);
    expect(await repository.saveAnswer(input)).toBe(false);
  });

  it('listEntries reads those of one ask, a missing text as an empty one', async () => {
    db.svoyakEntry.findMany.mockResolvedValueOnce([
      { seatId: 'seat-1', answer: 'Плотина' },
      { seatId: 'seat-2', answer: null },
    ]);
    expect(await repository.listEntries('ask-1')).toEqual([
      { seatId: 'seat-1', answer: 'Плотина' },
      { seatId: 'seat-2', answer: '' },
    ]);
    expect(db.svoyakEntry.findMany.mock.calls[0][0].where).toEqual({
      askId: 'ask-1',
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

describe('clips', () => {
  const data = {
    packId: 'p1',
    path: 'p1/a.mp3',
    contentType: 'audio/mpeg' as const,
    bytes: 100,
  };
  const row = {
    ...data,
    id: 'c1',
    originalName: 'melody.mp3',
    ready: false,
    createdAt: new Date(),
  };
  const clip = { ...data, id: 'c1', name: 'melody.mp3', ready: false };
  const input = {
    ...data,
    name: 'melody.mp3',
    ownerId: 'owner-1',
    maxClips: 200,
    maxBytes: 1000,
  };
  const used = (count: number, bytes: number | null) =>
    db.svoyakClip.aggregate.mockResolvedValueOnce({
      _count: count,
      _sum: { bytes },
    });

  it('addClip counts all clips of the owner under a lock', async () => {
    used(0, null);
    db.svoyakClip.create.mockResolvedValue(row);
    expect(await repository.addClip(input)).toEqual(clip);
    expect(db.svoyakClip.create).toHaveBeenCalledWith({
      data: { ...data, originalName: 'melody.mp3' },
    });
    expect(db.svoyakClip.aggregate.mock.calls[0][0].where).toEqual({
      pack: { ownerId: 'owner-1' },
    });
    const [sql, key] = db.$executeRaw.mock.calls[0];
    expect(sql.join('?')).toContain('pg_advisory_xact_lock');
    expect(key).toBe('svoyak-clips:owner-1');
    expect(db.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      db.svoyakClip.aggregate.mock.invocationCallOrder[0]
    );
  });

  it('addClip fills the space to the last byte, and no further', async () => {
    db.svoyakClip.create.mockResolvedValue(row);
    used(199, 900);
    expect(await repository.addClip(input)).toEqual(clip);
    used(199, 901);
    expect(await repository.addClip(input)).toBeNull();
    used(200, 0);
    expect(await repository.addClip(input)).toBeNull();
    expect(db.svoyakClip.create).toHaveBeenCalledTimes(1);
  });

  it('clipBytes adds up all clips of the owner, and is 0 without any', async () => {
    used(2, 300);
    expect(await repository.clipBytes('owner-1')).toBe(300);
    expect(db.svoyakClip.aggregate.mock.calls[0][0].where).toEqual({
      pack: { ownerId: 'owner-1' },
    });
    used(0, null);
    expect(await repository.clipBytes('owner-1')).toBe(0);
  });

  it('findClip looks in one pack only', async () => {
    db.svoyakClip.findFirst.mockResolvedValueOnce(row);
    expect(await repository.findClip('p1', 'c1')).toEqual(clip);
    expect(db.svoyakClip.findFirst).toHaveBeenCalledWith({
      where: { id: 'c1', packId: 'p1' },
    });
    db.svoyakClip.findFirst.mockResolvedValueOnce(null);
    expect(await repository.findClip('p2', 'c1')).toBeNull();
  });

  it('lists the finished ones of a pack, and the old others of an owner', async () => {
    db.svoyakClip.findMany.mockResolvedValue([row]);
    expect(await repository.listReadyClips('p1')).toEqual([clip]);
    expect(db.svoyakClip.findMany.mock.calls[0][0].where).toEqual({
      packId: 'p1',
      ready: true,
    });
    const before = new Date();
    expect(await repository.listUnfinishedClips('owner-1', before)).toEqual([
      clip,
    ]);
    expect(db.svoyakClip.findMany.mock.calls[1][0].where).toEqual({
      pack: { ownerId: 'owner-1' },
      ready: false,
      createdAt: { lt: before },
    });
  });

  it('finishClip stores the real size, and is false for a deleted clip', async () => {
    db.svoyakClip.updateMany.mockResolvedValueOnce({ count: 1 });
    const since = new Date();
    expect(await repository.finishClip('c1', 90, since)).toBe(true);
    expect(db.svoyakClip.updateMany).toHaveBeenCalledWith({
      where: { id: 'c1', createdAt: { gte: since } },
      data: { ready: true, bytes: 90 },
    });
    db.svoyakClip.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await repository.finishClip('c1', 90, since)).toBe(false);
  });

  it('deleteClips deletes by id', async () => {
    await repository.deleteClips(['c1', 'c2']);
    expect(db.svoyakClip.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['c1', 'c2'] } },
    });
  });
});
