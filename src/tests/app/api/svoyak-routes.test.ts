import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  service: {
    mayHost: vi.fn(),
    createGame: vi.fn(),
    createTestGame: vi.fn(),
    renameSeat: vi.fn(),
    setSeatMove: vi.fn(),
    join: vi.fn(),
    assertSeat: vi.fn(),
    assertOwner: vi.fn(),
    act: vi.fn(),
    undo: vi.fn(),
    press: vi.fn(),
    writeAnswer: vi.fn(),
    ownAnswer: vi.fn(),
    load: vi.fn(),
  },
  packs: { get: vi.fn(), create: vi.fn(), replace: vi.fn(), remove: vi.fn() },
  clips: {
    reserve: vi.fn(),
    finish: vi.fn(),
    remove: vi.fn(),
    ofRound: vi.fn(),
  },
  broadcastState: vi.fn(),
  broadcastRefresh: vi.fn(),
}));

vi.mock('@application/services/factories', () => ({
  getServices: () => ({
    svoyakService: mocks.service,
    svoyakPackService: mocks.packs,
    svoyakClipService: mocks.clips,
  }),
}));
vi.mock('@infrastructure/auth/get-current-user', () => ({
  getCurrentUserId: vi.fn(),
}));
vi.mock('@infrastructure/realtime/broadcast-svoyak', () => ({
  broadcastSvoyakState: mocks.broadcastState,
  broadcastSvoyakRefresh: mocks.broadcastRefresh,
}));

import { POST as createGame } from '@/app/api/svoyak/games/route';
import { POST as createPack } from '@/app/api/svoyak/packs/route';
import {
  DELETE as deletePack,
  PUT as replacePack,
} from '@/app/api/svoyak/packs/[packId]/route';
import { POST as reserveClip } from '@/app/api/svoyak/packs/[packId]/clips/route';
import { DELETE as deleteClip } from '@/app/api/svoyak/packs/[packId]/clips/[clipId]/route';
import { POST as finishClip } from '@/app/api/svoyak/packs/[packId]/clips/[clipId]/ready/route';
import { PATCH as changeSeat } from '@/app/api/svoyak/games/[gameId]/seats/[seatId]/route';
import { POST as join } from '@/app/api/svoyak/join/route';
import { GET as publicView } from '@/app/api/svoyak/games/[gameId]/route';
import { POST as act } from '@/app/api/svoyak/games/[gameId]/actions/route';
import {
  POST as press,
  maxDuration,
} from '@/app/api/svoyak/games/[gameId]/press/route';
import { GET as remoteView } from '@/app/api/svoyak/games/[gameId]/remote/route';
import { GET as seat } from '@/app/api/svoyak/games/[gameId]/seat/[seatId]/route';
import {
  GET as ownAnswer,
  PUT as writeAnswer,
} from '@/app/api/svoyak/games/[gameId]/seat/[seatId]/answer/route';
import { GET as tvView } from '@/app/api/svoyak/games/[gameId]/tv/route';
import { POST as undo } from '@/app/api/svoyak/games/[gameId]/undo/route';
import {
  toPublicView,
  toRemoteView,
  toTvView,
} from '@application/mappers/svoyak-views';
import type { RoundClip } from '@application/dtos/svoyak-clip.dto';
import { StaleActionError } from '@application/services/svoyak-service';
import type {
  GameRecord,
  SeatRecord,
} from '@domain/repositories/svoyak-repository';
import { SvoyakError } from '@domain/svoyak/error';
import { initialState } from '@domain/svoyak/state';
import { getCurrentUserId } from '@infrastructure/auth/get-current-user';
import { resetRateLimitStore } from '@lib/rate-limit';
import { makePack } from '../../domain/svoyak/fixtures';

const HOST_A = 'host-a';
const HOST_B = 'host-b';
const TOKEN = 'the-right-token';
const TOO_MANY = { code: 'rateLimited', error: expect.any(String) };
const BAD_INPUT = { code: 'badInput', error: expect.any(String) };

const GAME: GameRecord = {
  id: 'g1',
  packId: null,
  ownerId: HOST_A,
  joinCode: 'ABCD',
  content: makePack(),
  state: {
    ...initialState,
    phase: 'question',
    used: ['0.0'],
    chooser: 's1',
    question: {
      cell: { theme: 0, cell: 0 },
      price: 100,
      answered: [],
      opening: { id: 'o1', openedAt: 1000 },
      winner: null,
      revealed: false,
      clip: { startId: 'start-1', playing: true },
    },
  },
  version: 4,
  canUndo: true,
  now: 2000,
};
const makeSeat = (id: string, name: string): SeatRecord => ({
  id,
  gameId: 'g1',
  name,
  tokenHash: 'secret-hash',
  moveOpen: false,
  tested: true,
  startScore: 0,
});
const SEATS = [makeSeat('s1', 'Миша'), makeSeat('s2', 'Лена')];
const PRESSES = [{ id: 'p1', seatId: 's2', reactionMs: 300, arrivedAt: 1300 }];
const ENTRIES = [{ seatId: 's2', answer: 'Плотина' }];
const loaded = (settled = false) => ({
  game: GAME,
  seats: SEATS,
  presses: PRESSES,
  entries: ENTRIES,
  settled,
});

const CLIPS: RoundClip[] = [
  { id: 'c1', kind: 'sound', url: 'https://files/a.mp3' },
];

const ctx = { params: Promise.resolve({ gameId: 'g1' }) };
const get = (headers: Record<string, string> = {}) =>
  new Request('http://localhost/api', { headers });
const postRaw = (body: string, headers: Record<string, string> = {}) =>
  new Request('http://localhost/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  });
const post = (body: unknown, headers?: Record<string, string>) =>
  postRaw(JSON.stringify(body), headers);

const pressAs = (
  seatId: string,
  { token = TOKEN, ip = '1.1.1.1' }: { token?: string | null; ip?: string } = {}
) =>
  press(
    post(
      { seatId, openingId: 'o1', reactionMs: 300 },
      {
        'x-forwarded-for': ip,
        ...(token !== null && { 'x-seat-token': token }),
      }
    ),
    ctx
  );

const seatAs = (token: string | null, seatId = 's1') =>
  seat(get(token === null ? {} : { 'x-seat-token': token }), {
    params: Promise.resolve({ gameId: 'g1', seatId }),
  });

const joinFrom = (ip: string) =>
  join(post({ joinCode: ' abcd ', name: ' Аня ' }, { 'x-forwarded-for': ip }));

let log: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  resetRateLimitStore();
  log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(getCurrentUserId).mockResolvedValue(HOST_A);
  mocks.service.mayHost.mockImplementation((id: string) => id === HOST_A);
  mocks.service.assertOwner.mockImplementation(
    async (gameId: string, userId: string) => {
      if (gameId !== 'g1' || userId !== HOST_A) {
        throw new SvoyakError('notFound', 'Game not found');
      }
      return GAME;
    }
  );
  const checkToken = (seatId: string, token: string) => {
    if (!SEATS.some(({ id }) => id === seatId) || token !== TOKEN) {
      throw new SvoyakError('notFound', 'Seat not found');
    }
  };
  mocks.service.assertSeat.mockImplementation(
    async (_: string, seatId: string, token: string) => {
      checkToken(seatId, token);
      return SEATS.find(({ id }) => id === seatId);
    }
  );
  mocks.service.press.mockImplementation(
    async ({ seatId, token }: { seatId: string; token: string }) => {
      checkToken(seatId, token);
      return { result: 'late' };
    }
  );
  mocks.service.join.mockResolvedValue({
    gameId: 'g1',
    seatId: 's3',
    token: 'new-token',
  });
  mocks.service.load.mockResolvedValue(loaded());
  mocks.clips.ofRound.mockImplementation(async (game: GameRecord) =>
    game === GAME ? CLIPS : []
  );
});

const finish = { from: 4, action: { type: 'finish' } };

const seatCtx = (seatId = 's1') => ({
  params: Promise.resolve({ gameId: 'g1', seatId }),
});

const ownerRoutes = [
  {
    name: 'GET tv',
    call: () => tvView(get(), ctx),
    action: mocks.service.load,
    args: ['g1'],
    answer: toTvView(GAME, SEATS, CLIPS),
  },
  {
    name: 'GET remote',
    call: () => remoteView(get(), ctx),
    action: mocks.service.load,
    args: ['g1'],
    answer: toRemoteView(GAME, SEATS, PRESSES, CLIPS),
  },
  {
    name: 'POST actions',
    call: () => act(post(finish), ctx),
    action: mocks.service.act,
    args: ['g1', 4, { type: 'finish' }],
    answer: { ok: true },
  },
  {
    name: 'POST undo',
    call: () => undo(post({ from: 4 }), ctx),
    action: mocks.service.undo,
    args: ['g1', 4],
    answer: { ok: true },
  },
  {
    name: 'PATCH seat name',
    call: () => changeSeat(post({ name: ' Аня ' }), seatCtx()),
    action: mocks.service.renameSeat,
    args: ['g1', 's1', 'Аня'],
    answer: { ok: true },
  },
  {
    name: 'PATCH seat move',
    call: () => changeSeat(post({ moveOpen: true }), seatCtx()),
    action: mocks.service.setSeatMove,
    args: ['g1', 's1', true],
    answer: { ok: true },
  },
];

describe('owner routes', () => {
  it.each(ownerRoutes)(
    '$name: answers the owner, after the owner check',
    async ({ call, action, args, answer }) => {
      const response = await call();

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(answer);
      expect(mocks.service.assertOwner).toHaveBeenCalledWith('g1', HOST_A);
      expect(action).toHaveBeenCalledWith(...args);
      expect(
        mocks.service.assertOwner.mock.invocationCallOrder[0]
      ).toBeLessThan(action.mock.invocationCallOrder[0]);
    }
  );

  it.each(ownerRoutes)(
    '$name: another host gets 404 and nothing runs',
    async ({ call, action }) => {
      vi.mocked(getCurrentUserId).mockResolvedValue(HOST_B);

      const response = await call();

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        code: 'notFound',
        error: 'Game not found',
      });
      expect(action).not.toHaveBeenCalled();
      expect(mocks.broadcastState).not.toHaveBeenCalled();
    }
  );

  it.each(ownerRoutes)(
    '$name: signed out gets 401 and nothing runs',
    async ({ call, action }) => {
      vi.mocked(getCurrentUserId).mockResolvedValue(null);

      const response = await call();

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({
        code: 'signedOut',
        error: expect.any(String),
      });
      expect(mocks.service.assertOwner).not.toHaveBeenCalled();
      expect(action).not.toHaveBeenCalled();
    }
  );

  it.each([
    ['actions', act],
    ['undo', undo],
  ])('POST %s: a bad body is 400 for the owner only', async (_, route) => {
    const asOwner = await route(postRaw('{nope'), ctx);
    expect(asOwner.status).toBe(400);
    expect(await asOwner.json()).toEqual(BAD_INPUT);

    vi.mocked(getCurrentUserId).mockResolvedValue(HOST_B);
    expect((await route(postRaw('{nope'), ctx)).status).toBe(404);
    vi.mocked(getCurrentUserId).mockResolvedValue(null);
    expect((await route(postRaw('{nope'), ctx)).status).toBe(401);
  });
});

describe('POST games', () => {
  const body = { test: true, tvLanguage: 'ru' };

  it('creates a test game in the language of the TV', async () => {
    mocks.service.createTestGame.mockResolvedValue({ gameId: 'g9' });

    const response = await createGame(post(body));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ gameId: 'g9' });
    expect(mocks.service.createTestGame).toHaveBeenCalledWith(HOST_A, 'ru');
  });

  it('is 401 when signed out, whatever the body', async () => {
    vi.mocked(getCurrentUserId).mockResolvedValue(null);
    expect((await createGame(postRaw('{nope'))).status).toBe(401);
    expect(mocks.service.createTestGame).not.toHaveBeenCalled();
  });

  it('is 404 for a user who may not host this mode', async () => {
    mocks.service.createTestGame.mockRejectedValue(
      new SvoyakError('notFound', 'Not found')
    );
    expect((await createGame(post(body))).status).toBe(404);
  });

  it('creates a game from a pack', async () => {
    mocks.service.createGame.mockResolvedValue({ gameId: 'g9' });
    const response = await createGame(post({ packId: 'p1', tvLanguage: 'en' }));
    expect(await response.json()).toEqual({ gameId: 'g9' });
    expect(mocks.service.createGame).toHaveBeenCalledWith(HOST_A, 'p1', 'en');
    expect(mocks.service.createTestGame).not.toHaveBeenCalled();
  });

  it.each([
    {},
    { tvLanguage: 'ru' },
    { test: true, tvLanguage: 'de' },
    { packId: 'p\x00', tvLanguage: 'en' },
  ])('is 400 for %j', async (bad) => {
    const response = await createGame(post(bad));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(BAD_INPUT);
    expect(mocks.service.createTestGame).not.toHaveBeenCalled();
  });
});

describe('PATCH seat', () => {
  it('refreshes the screens once it is saved', async () => {
    await changeSeat(post({ name: 'Аня' }), seatCtx());
    expect(mocks.broadcastRefresh).toHaveBeenCalledExactlyOnceWith('g1');
  });

  it('answers a taken name with its code, and stays quiet', async () => {
    mocks.service.renameSeat.mockRejectedValue(
      new SvoyakError('nameTaken', 'For the log')
    );
    const response = await changeSeat(post({ name: 'Лена' }), seatCtx());
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'nameTaken' });
    expect(mocks.broadcastRefresh).not.toHaveBeenCalled();
  });

  it('is 400 for a bad body and 404 for an id that cannot exist', async () => {
    expect((await changeSeat(post({}), seatCtx())).status).toBe(400);
    const missing = await changeSeat(post({ name: 'Аня' }), seatCtx('s\x00'));
    expect(missing.status).toBe(404);
    expect(mocks.service.renameSeat).not.toHaveBeenCalled();
  });
});

describe('packs', () => {
  const json = '{"title":"Pack"}';
  const packCtx = (packId = 'p1') => ({ params: Promise.resolve({ packId }) });
  const routes = [
    {
      name: 'POST',
      call: () => createPack(post({ json })),
      action: mocks.packs.create,
      args: [HOST_A, json],
      answer: { packId: 'p1' },
    },
    {
      name: 'PUT',
      call: () => replacePack(post({ json }), packCtx()),
      action: mocks.packs.replace,
      args: [HOST_A, 'p1', json],
      answer: { ok: true },
    },
    {
      name: 'DELETE',
      call: () => deletePack(get(), packCtx()),
      action: mocks.packs.remove,
      args: [HOST_A, 'p1'],
      answer: { ok: true },
    },
  ];

  beforeEach(() => {
    mocks.packs.create.mockResolvedValue({ packId: 'p1' });
  });

  it.each(routes)('$name: acts for the signed-in host', async (route) => {
    const response = await route.call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(route.answer);
    expect(route.action).toHaveBeenCalledWith(...route.args);
  });

  it.each(routes)('$name: 401 signed out, 404 for no host', async (route) => {
    vi.mocked(getCurrentUserId).mockResolvedValue(null);
    expect((await route.call()).status).toBe(401);
    vi.mocked(getCurrentUserId).mockResolvedValue(HOST_B);
    expect((await route.call()).status).toBe(404);
    expect(route.action).not.toHaveBeenCalled();
  });

  it.each(routes)('$name: passes a refusal on', async ({ call, action }) => {
    action.mockRejectedValue(new SvoyakError('packInvalid', 'For the log'));
    const response = await call();
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'packInvalid' });
  });

  it("PUT: another host's pack is 404 whatever the body", async () => {
    mocks.packs.get.mockRejectedValue(
      new SvoyakError('notFound', 'Pack not found')
    );
    expect((await replacePack(postRaw('{nope'), packCtx())).status).toBe(404);
  });

  it('a body without text, or with too much, is 400', async () => {
    const long = { json: 'x'.repeat(500_001) };
    for (const body of [{}, long]) {
      expect((await createPack(post(body))).status).toBe(400);
      expect((await replacePack(post(body), packCtx())).status).toBe(400);
    }
    expect(mocks.packs.create).not.toHaveBeenCalled();
    expect(mocks.packs.replace).not.toHaveBeenCalled();
  });

  it('an id that cannot exist is 404', async () => {
    expect((await deletePack(get(), packCtx('p\x00'))).status).toBe(404);
    expect(mocks.packs.remove).not.toHaveBeenCalled();
  });
});

describe('clips', () => {
  const body = { name: ' a.mp3 ', bytes: 5, contentType: 'audio/mpeg' };
  const input = { ...body, name: 'a.mp3' };
  const clipCtx = (packId = 'p1', clipId = 'c1') => ({
    params: Promise.resolve({ packId, clipId }),
  });
  const reserve = (sent: unknown = body, packId?: string) =>
    reserveClip(post(sent), clipCtx(packId));
  const routes = [
    {
      name: 'POST',
      call: (packId?: string) => reserve(body, packId),
      action: mocks.clips.reserve,
      args: [HOST_A, 'p1', input],
      answer: { clipId: 'c1', uploadUrl: 'https://upload' },
    },
    {
      name: 'POST ready',
      call: (packId?: string) => finishClip(get(), clipCtx(packId)),
      action: mocks.clips.finish,
      args: [HOST_A, 'p1', 'c1'],
      answer: { id: 'c1', name: 'a.mp3', kind: 'sound', bytes: 5, url: 'u' },
    },
    {
      name: 'DELETE',
      call: (packId?: string) => deleteClip(get(), clipCtx(packId)),
      action: mocks.clips.remove,
      args: [HOST_A, 'p1', 'c1'],
      answer: { ok: true },
    },
  ];

  beforeEach(() => {
    mocks.clips.reserve.mockResolvedValue(routes[0].answer);
    mocks.clips.finish.mockResolvedValue(routes[1].answer);
  });

  it.each(routes)('$name: acts for the signed-in host', async (route) => {
    const response = await route.call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(route.answer);
    expect(route.action).toHaveBeenCalledExactlyOnceWith(...route.args);
  });

  it.each(routes)('$name: 401 signed out, 404 for no host', async (route) => {
    vi.mocked(getCurrentUserId).mockResolvedValue(null);
    expect((await route.call()).status).toBe(401);
    vi.mocked(getCurrentUserId).mockResolvedValue(HOST_B);
    expect((await route.call()).status).toBe(404);
    expect(route.action).not.toHaveBeenCalled();
  });

  it.each(routes)('$name: an id that cannot exist is 404', async (route) => {
    expect((await route.call('p\x00')).status).toBe(404);
    expect(route.action).not.toHaveBeenCalled();
  });

  it.each(routes)('$name: passes a refusal on', async ({ call, action }) => {
    action.mockRejectedValue(new SvoyakError('clipType', 'For the log'));
    const response = await call();
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'clipType' });
  });

  it("POST: another host's pack is 404 whatever the body", async () => {
    mocks.packs.get.mockRejectedValue(
      new SvoyakError('notFound', 'Pack not found')
    );
    const response = await reserveClip(postRaw('{nope'), clipCtx());
    expect(response.status).toBe(404);
  });

  it.each([
    {},
    { ...body, name: ' ' },
    { ...body, name: 'x'.repeat(256) },
    { ...body, name: 'a\x00.mp3' },
    { ...body, bytes: 0 },
    { ...body, bytes: 1.5 },
    { ...body, bytes: '5' },
    { ...body, contentType: undefined },
  ])('POST: 400 for %j', async (sent) => {
    const response = await reserve(sent);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(BAD_INPUT);
    expect(mocks.clips.reserve).not.toHaveBeenCalled();
  });

  it('POST: stops the 31st upload of a host in a minute', async () => {
    for (let n = 1; n <= 30; n += 1) {
      expect((await reserve()).status).toBe(200);
    }
    const response = await reserve();
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual(TOO_MANY);
  });
});

describe('POST join', () => {
  it('gives the seat and its token, and refreshes the screens', async () => {
    const response = await joinFrom('1.1.1.1');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      gameId: 'g1',
      seatId: 's3',
      token: 'new-token',
    });
    expect(mocks.service.join).toHaveBeenCalledWith('ABCD', 'Аня');
    expect(mocks.broadcastRefresh).toHaveBeenCalledWith('g1');
  });

  it('lets 12 phones behind one address in, and stops the 61st try', async () => {
    const statuses: number[] = [];
    for (let n = 1; n <= 61; n += 1) {
      statuses.push((await joinFrom('1.1.1.1')).status);
    }
    expect(statuses.slice(0, 12)).toEqual(Array(12).fill(200));
    expect(statuses.slice(12, 60)).toEqual(Array(48).fill(200));
    expect(statuses[60]).toBe(429);
    expect(await (await joinFrom('1.1.1.1')).json()).toEqual(TOO_MANY);
    expect((await joinFrom('2.2.2.2')).status).toBe(200);
  });

  it.each([
    ['nameTaken', 400],
    ['gameFull', 400],
    ['gameOver', 400],
    ['notFound', 404],
  ] as const)('answers %s with %d and its code', async (code, status) => {
    mocks.service.join.mockRejectedValue(new SvoyakError(code, 'For the log'));
    const response = await joinFrom('1.1.1.1');
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ code, error: 'For the log' });
    expect(mocks.broadcastRefresh).not.toHaveBeenCalled();
  });

  it.each(['{nope', '"text"', '{"joinCode":"ABCD","name":"  "}'])(
    'is 400 for the body %s',
    async (body) => {
      const response = await join(postRaw(body));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual(BAD_INPUT);
    }
  );
});

describe('GET games/[gameId]', () => {
  it('gives anyone the public view, without asking who they are', async () => {
    const response = await publicView(get(), ctx);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(toPublicView(GAME, SEATS));
    expect(getCurrentUserId).not.toHaveBeenCalled();
  });

  it('is 404 for a missing game', async () => {
    mocks.service.load.mockRejectedValue(
      new SvoyakError('notFound', 'Game not found')
    );
    expect((await publicView(get(), ctx)).status).toBe(404);
  });
});

describe.each([
  ['public', publicView],
  ['tv', tvView],
  ['remote', remoteView],
])('a read that names the winner: %s', (_, route) => {
  it('broadcasts the public view', async () => {
    mocks.service.load.mockResolvedValue(loaded(true));
    expect((await route(get(), ctx)).status).toBe(200);
    expect(mocks.broadcastState).toHaveBeenCalledExactlyOnceWith(
      toPublicView(GAME, SEATS)
    );
  });

  it('stays quiet when it changed nothing', async () => {
    await route(get(), ctx);
    expect(mocks.broadcastState).not.toHaveBeenCalled();
  });

  it('answers although the broadcast fails', async () => {
    mocks.service.load.mockResolvedValue(loaded(true));
    mocks.broadcastState.mockRejectedValue(new Error('no broadcast'));
    expect((await route(get(), ctx)).status).toBe(200);
  });
});

describe('the answer of a seat', () => {
  const body = { askId: 'w1', answer: ' Плотина ' };
  const write = (
    sent: unknown = body,
    { token = TOKEN, seatId = 's1' }: { token?: string; seatId?: string } = {}
  ) => writeAnswer(post(sent, { 'x-seat-token': token }), seatCtx(seatId));
  const read = (token = TOKEN) =>
    ownAnswer(get({ 'x-seat-token': token }), seatCtx());

  beforeEach(() => {
    mocks.service.writeAnswer.mockResolvedValue({ result: 'saved' });
    mocks.service.ownAnswer.mockResolvedValue({ askId: 'w1', answer: 'Пло' });
  });

  it('is saved with the token of its seat, and broadcast to nobody', async () => {
    const response = await write();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ result: 'saved' });
    expect(mocks.service.writeAnswer).toHaveBeenCalledWith({
      gameId: 'g1',
      seatId: 's1',
      token: TOKEN,
      askId: 'w1',
      answer: 'Плотина',
    });
    expect(mocks.broadcastState).not.toHaveBeenCalled();
    expect(mocks.broadcastRefresh).not.toHaveBeenCalled();
  });

  it('cannot name another seat or game in its body', async () => {
    await write({ ...body, seatId: 's2', gameId: 'g2', token: 'other' });
    expect(mocks.service.writeAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ seatId: 's1', gameId: 'g1', token: TOKEN })
    );
  });

  it('is read back with the token', async () => {
    expect(await (await read()).json()).toEqual({ askId: 'w1', answer: 'Пло' });
    expect(mocks.service.ownAnswer).toHaveBeenCalledWith('g1', 's1', TOKEN);
  });

  it('is 404 when the service refuses the seat', async () => {
    const refusal = new SvoyakError('notFound', 'Seat not found');
    mocks.service.writeAnswer.mockRejectedValue(refusal);
    mocks.service.ownAnswer.mockRejectedValue(refusal);
    expect((await write()).status).toBe(404);
    expect((await read()).status).toBe(404);
  });

  it.each([
    'text',
    { answer: 'x' },
    { askId: 'w1' },
    { askId: 'w1', answer: 'x'.repeat(201) },
  ])('is 400 for %j', async (sent) => {
    const response = await write(sent);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(BAD_INPUT);
    expect(mocks.service.writeAnswer).not.toHaveBeenCalled();
  });

  it('stops the 151st save in a minute, not another seat or the real owner', async () => {
    for (let n = 1; n <= 150; n += 1) {
      expect((await write(body, { token: 'wrong' })).status).toBe(200);
    }
    const response = await write(body, { token: 'wrong' });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual(TOO_MANY);
    expect((await write()).status).toBe(200);
    expect((await write(body, { seatId: 's2' })).status).toBe(200);
  });
});

describe('what was typed', () => {
  it('reaches the remote, the TV as a number, and the phones not at all', async () => {
    const question = {
      ...GAME.state.question,
      opening: null,
      special: 'all',
      writing: { askId: 'w1', open: false },
    };
    const game = { ...GAME, state: { ...GAME.state, question } };
    mocks.service.load.mockResolvedValue({ ...loaded(), game });
    const [remote, tv, open] = await Promise.all(
      [remoteView, tvView, publicView].map(async (route) =>
        (await route(get(), ctx)).json()
      )
    );
    expect(remote.answers).toContainEqual({
      seatId: 's2',
      answer: 'Плотина',
      matches: false,
    });
    expect(tv.wroteCount).toBe(1);
    expect(JSON.stringify([tv, open])).not.toContain('Плотина');
  });
});

describe('POST press', () => {
  it('passes the press on and answers its result', async () => {
    const response = await pressAs('s1');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ result: 'late' });
    expect(mocks.service.press).toHaveBeenCalledWith({
      gameId: 'g1',
      seatId: 's1',
      token: TOKEN,
      openingId: 'o1',
      reactionMs: 300,
      onSaved: expect.any(Function),
      onTested: expect.any(Function),
    });
    expect(mocks.broadcastState).not.toHaveBeenCalled();
    expect(mocks.broadcastRefresh).not.toHaveBeenCalled();
    expect(maxDuration).toBe(10);
  });

  it('broadcasts the public view once the winner is saved', async () => {
    mocks.service.press.mockImplementation(
      async ({ onSaved }: { onSaved: () => Promise<void> }) => {
        await onSaved();
        expect(mocks.broadcastState).toHaveBeenCalledExactlyOnceWith(
          toPublicView(GAME, SEATS)
        );
        return { result: 'won' };
      }
    );
    expect(await (await pressAs('s1')).json()).toEqual({ result: 'won' });
    expect(mocks.broadcastState).toHaveBeenCalledTimes(1);
  });

  it('refreshes the screens only for the press that lit the seat', async () => {
    let lit = false;
    mocks.service.press.mockImplementation(
      async ({ onTested }: { onTested: () => Promise<void> }) => {
        if (!lit) await onTested();
        lit = true;
        return { result: 'tested' };
      }
    );
    const testPress = async () => {
      const response = await press(
        post(
          { seatId: 's1', openingId: null, reactionMs: 0 },
          { 'x-seat-token': TOKEN }
        ),
        ctx
      );
      return response.json();
    };

    expect(await testPress()).toEqual({ result: 'tested' });
    expect(mocks.broadcastRefresh).toHaveBeenCalledExactlyOnceWith('g1');
    expect(await testPress()).toEqual({ result: 'tested' });
    expect(mocks.broadcastRefresh).toHaveBeenCalledTimes(1);
  });

  it('answers a missing, a wrong token and an unknown seat alike', async () => {
    const answers = await Promise.all(
      [
        pressAs('s1', { token: null }),
        pressAs('s1', { token: 'wrong' }),
        pressAs('nope'),
      ].map(async (sent) => {
        const response = await sent;
        return [response.status, await response.json()];
      })
    );
    const refusal = [404, { code: 'notFound', error: 'Seat not found' }];
    expect(answers).toEqual([refusal, refusal, refusal]);
    expect(JSON.stringify(log.mock.calls)).not.toContain('wrong');
  });

  it.each([
    { seatId: 's1', openingId: 'o1', reactionMs: -1 },
    { seatId: 's1', reactionMs: 300 },
  ])('is 400 for %j', async (body) => {
    const response = await press(post(body, { 'x-seat-token': TOKEN }), ctx);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(BAD_INPUT);
    expect(mocks.service.press).not.toHaveBeenCalled();
  });

  it('stops the 61st press of a seat in a minute, not another seat', async () => {
    for (let n = 1; n <= 60; n += 1) {
      expect((await pressAs('s1')).status).toBe(200);
    }
    const response = await pressAs('s1');
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual(TOO_MANY);
    expect((await pressAs('s2')).status).toBe(200);
  });

  it('60 presses with a wrong token do not block the right one', async () => {
    for (let n = 1; n <= 60; n += 1) {
      expect((await pressAs('s1', { token: 'wrong' })).status).toBe(404);
    }
    expect((await pressAs('s1', { token: 'wrong' })).status).toBe(429);
    expect((await pressAs('s1')).status).toBe(200);
  });

  it('lets 12 seats on one address press 60 times each', async () => {
    mocks.service.press.mockResolvedValue({ result: 'late' });
    for (let n = 1; n <= 12; n += 1) {
      const token = `token-${n}`;
      for (let i = 1; i <= 60; i += 1) {
        expect((await pressAs(`seat-${n}`, { token })).status).toBe(200);
      }
    }
    expect(mocks.service.press).toHaveBeenCalledTimes(720);
  });

  it('a seat far over its limit takes nothing from its neighbours', async () => {
    for (let n = 1; n <= 2000; n += 1) await pressAs('s1');
    expect((await pressAs('s1')).status).toBe(429);
    expect((await pressAs('s2')).status).toBe(200);
    expect(mocks.service.press).toHaveBeenCalledTimes(61);
  });

  it('stops random tokens from one address after 1800 in a minute', async () => {
    for (let n = 1; n <= 1800; n += 1) {
      expect((await pressAs('s1', { token: `random-${n}` })).status).toBe(404);
    }
    const response = await pressAs('s1', { token: 'random-1801' });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual(TOO_MANY);
    expect(mocks.service.press).toHaveBeenCalledTimes(1800);
    expect((await pressAs('s1', { ip: '2.2.2.2' })).status).toBe(200);
  });
});

describe('GET seat', () => {
  it('names the seat for its token, and nothing else', async () => {
    const response = await seatAs(TOKEN);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ seatId: 's1', name: 'Миша' });
  });

  it('answers a missing, a wrong token and an unknown seat alike', async () => {
    for (const sent of [seatAs(null), seatAs('wrong'), seatAs(TOKEN, 'nope')]) {
      const response = await sent;
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        code: 'notFound',
        error: 'Seat not found',
      });
    }
  });
});

describe('a saved action or undo', () => {
  const routes: [string, () => Promise<Response>, typeof mocks.service.act][] =
    [
      ['action', () => act(post(finish), ctx), mocks.service.act],
      ['undo', () => undo(post({ from: 4 }), ctx), mocks.service.undo],
    ];

  it.each(routes)('%s: broadcasts before it answers', async (_, call) => {
    let sent = false;
    mocks.broadcastState.mockImplementation(async () => {
      await new Promise((resolve) => setImmediate(resolve));
      sent = true;
    });
    await call();
    expect(sent).toBe(true);
    expect(mocks.broadcastState).toHaveBeenCalledExactlyOnceWith(
      toPublicView(GAME, SEATS)
    );
  });

  it.each(routes)('%s: stands when the broadcast fails', async (_, call) => {
    const failure = new Error('no broadcast');
    mocks.broadcastState.mockRejectedValue(failure);
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(log).toHaveBeenCalledWith(expect.any(String), failure);
  });

  it.each(routes)(
    '%s: stands when the view for the broadcast cannot be read',
    async (_, call) => {
      const failure = new Error('connection lost');
      mocks.service.load.mockRejectedValue(failure);
      const response = await call();
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true });
      expect(log).toHaveBeenCalledWith(expect.any(String), failure);
      expect(mocks.broadcastState).not.toHaveBeenCalled();
    }
  );

  it.each(routes)(
    '%s: out of date is 409 and broadcasts nothing',
    async (_, call, method) => {
      method.mockRejectedValue(new StaleActionError());
      const response = await call();
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: 'stale' });
      expect(mocks.broadcastState).not.toHaveBeenCalled();
    }
  );

  it.each(routes)(
    '%s: a database error is 500 without its message',
    async (_, call, method) => {
      const failure = new Error('password authentication failed for db-7');
      method.mockRejectedValue(failure);
      const response = await call();
      expect(response.status).toBe(500);
      const text = await response.text();
      expect(JSON.parse(text)).toMatchObject({ code: 'unknown' });
      expect(text).not.toContain('password');
      expect(log).toHaveBeenCalledWith(expect.any(String), failure);
    }
  );
});

describe('a control character, which the database cannot store', () => {
  const NUL = '\x00';
  const badGame = { params: Promise.resolve({ gameId: `g1${NUL}` }) };
  const token = { 'x-seat-token': TOKEN };
  const pressBody = { seatId: 's1', openingId: 'o1', reactionMs: 300 };
  const seatWith = (gameId: string, seatId: string) =>
    seat(get(token), { params: Promise.resolve({ gameId, seatId }) });

  const expectNothingAsked = () =>
    Object.values(mocks.service).forEach((method) =>
      expect(method).not.toHaveBeenCalled()
    );

  it.each<[string, () => Promise<Response>]>([
    ['GET game', () => publicView(get(), badGame)],
    ['GET tv', () => tvView(get(), badGame)],
    ['GET remote', () => remoteView(get(), badGame)],
    ['POST actions', () => act(post(finish), badGame)],
    ['POST undo', () => undo(post({ from: 4 }), badGame)],
    ['POST press', () => press(post(pressBody, token), badGame)],
    ['GET seat, in the game', () => seatWith(`g1${NUL}`, 's1')],
    ['GET seat, in the seat', () => seatWith('g1', `s1${NUL}`)],
  ])('in the address is 404: %s', async (_, call) => {
    const response = await call();
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'notFound' });
    expectNothingAsked();
  });

  it('in the address of a host route is still 401 when signed out', async () => {
    vi.mocked(getCurrentUserId).mockResolvedValue(null);
    expect((await tvView(get(), badGame)).status).toBe(401);
  });

  it.each<[string, () => Promise<Response>]>([
    ['join code', () => join(post({ joinCode: `AB${NUL}D`, name: 'Аня' }))],
    ['name', () => join(post({ joinCode: 'ABCD', name: `А${NUL}ня` }))],
    [
      'seat id',
      () => press(post({ ...pressBody, seatId: `s${NUL}1` }, token), ctx),
    ],
  ])('in the body is 400: %s', async (_, call) => {
    const response = await call();
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(BAD_INPUT);
    expectNothingAsked();
  });
});
