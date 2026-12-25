import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';

const mocks = vi.hoisted(() => ({
  svoyakService: {
    mayHost: vi.fn(),
    listGames: vi.fn(),
    assertOwner: vi.fn(),
  },
  svoyakPackService: { list: vi.fn(), get: vi.fn() },
  svoyakClipService: { list: vi.fn() },
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  }),
}));

vi.mock('@application/services/factories', () => ({
  getServices: () => ({
    svoyakService: mocks.svoyakService,
    svoyakPackService: mocks.svoyakPackService,
    svoyakClipService: mocks.svoyakClipService,
  }),
}));
vi.mock('@infrastructure/auth/get-current-user', () => ({
  getCurrentUserId: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
  redirect: mocks.redirect,
}));
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'accept-language': 'ru-RU,ru;q=0.9' }),
}));
// The pages only hand data to these client components
vi.mock('@components/svoyak/games-screen', () => ({ GamesScreen: () => null }));
vi.mock('@components/svoyak/pack-editor', () => ({ PackEditor: () => null }));
vi.mock('@components/svoyak/tv-screen', () => ({ TvScreen: () => null }));
vi.mock('@components/svoyak/remote-screen', () => ({
  RemoteScreen: () => null,
}));
vi.mock('@components/svoyak/phone-screen', () => ({ PhoneScreen: () => null }));
vi.mock('@components/svoyak/join-form', () => ({ JoinScreen: () => null }));

import GamesPage from '@/app/(host)/host/svoyak/page';
import PackPage from '@/app/(host)/host/svoyak/packs/[packId]/page';
import RemotePage from '@/app/(host)/host/svoyak/[gameId]/remote/page';
import TvPage from '@/app/(host)/host/svoyak/[gameId]/tv/page';
import PhonePage from '@/app/(player)/svoyak/[gameId]/page';
import JoinPage from '@/app/(player)/svoyak/page';
import { SVOYAK_TEST_PACK } from '@application/services/svoyak-test-pack';
import { SvoyakError } from '@domain/svoyak/error';
import { initialState } from '@domain/svoyak/state';
import { getCurrentUserId } from '@infrastructure/auth/get-current-user';

const HOST = 'host-1';
const game = {
  id: 'g1',
  packId: null,
  ownerId: HOST,
  joinCode: 'ABCD',
  content: SVOYAK_TEST_PACK,
  state: initialState,
  version: 0,
  canUndo: false,
  now: 0,
};

const CLIPS = { clips: [], usedBytes: 5 };
const packs = [{ id: 'p1', title: 'Party', problemCount: 2 }];

const propsOf = async (page: Promise<unknown>) =>
  ((await page) as ReactElement<Record<string, unknown>>).props;
const params = Promise.resolve({ gameId: 'g1' });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentUserId).mockResolvedValue(HOST);
  mocks.svoyakService.mayHost.mockImplementation((id: string) => id === HOST);
  mocks.svoyakService.listGames.mockResolvedValue([game]);
  mocks.svoyakPackService.list.mockResolvedValue(packs);
  mocks.svoyakPackService.get.mockImplementation(
    async (userId: string, packId: string) => {
      if (packId !== 'p1' || userId !== HOST)
        throw new SvoyakError('notFound', 'Pack not found');
      return { id: 'p1', content: SVOYAK_TEST_PACK };
    }
  );
  mocks.svoyakClipService.list.mockResolvedValue(CLIPS);
  mocks.svoyakService.assertOwner.mockImplementation(
    async (gameId: string, userId: string) => {
      if (gameId !== 'g1' || userId !== HOST)
        throw new SvoyakError('notFound', 'Game not found');
      return game;
    }
  );
});

describe('/host/svoyak', () => {
  it('lists games and packs without a question or an answer', async () => {
    expect(await propsOf(GamesPage())).toEqual({
      games: [
        { id: 'g1', title: 'Test board', joinCode: 'ABCD', phase: 'lobby' },
      ],
      packs,
      initialLanguage: 'ru',
    });
  });

  it('sends a signed-out visitor to login', async () => {
    vi.mocked(getCurrentUserId).mockResolvedValue(null);
    await expect(GamesPage()).rejects.toThrow(
      'NEXT_REDIRECT /login?redirect=%2Fhost%2Fsvoyak'
    );
  });

  it('is not found for a user who may not host this mode', async () => {
    vi.mocked(getCurrentUserId).mockResolvedValue('other');
    await expect(GamesPage()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mocks.svoyakService.listGames).not.toHaveBeenCalled();
  });
});

describe('the page of a pack', () => {
  const open = (packId: string) =>
    PackPage({ params: Promise.resolve({ packId }) });

  it('gives its owner the stored pack', async () => {
    expect(await propsOf(open('p1'))).toMatchObject({
      packId: 'p1',
      savedContent: SVOYAK_TEST_PACK,
      savedClips: CLIPS,
    });
    expect(mocks.svoyakClipService.list).toHaveBeenCalledWith(HOST, 'p1');
  });

  it('is empty for a new pack', async () => {
    expect(await propsOf(open('new'))).toEqual({
      packId: null,
      savedContent: null,
      savedClips: { clips: [], usedBytes: 0 },
      initialLanguage: 'ru',
    });
    expect(mocks.svoyakPackService.get).not.toHaveBeenCalled();
  });

  it.each(['p2', 'a\x00b'])('is not found for %j', async (packId) => {
    await expect(open(packId)).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mocks.svoyakClipService.list).not.toHaveBeenCalled();
  });

  it.each(['p1', 'new'])(
    'is not found for a user who may not host: %s',
    async (packId) => {
      vi.mocked(getCurrentUserId).mockResolvedValue('other');
      await expect(open(packId)).rejects.toThrow('NEXT_NOT_FOUND');
    }
  );

  it('sends a signed-out visitor to login', async () => {
    vi.mocked(getCurrentUserId).mockResolvedValue(null);
    await expect(open('p1')).rejects.toThrow('NEXT_REDIRECT /login');
  });

  it('does not hide a failure', async () => {
    mocks.svoyakPackService.get.mockRejectedValue(new Error('no database'));
    await expect(open('p1')).rejects.toThrow('no database');
  });
});

describe.each([
  { name: 'TV', page: TvPage },
  { name: 'remote', page: RemotePage },
])('the $name page', ({ page }) => {
  it('gives its owner nothing of the pack', async () => {
    const props = await propsOf(page({ params }));
    expect(props).toMatchObject({ gameId: 'g1' });
    expect(JSON.stringify(props)).not.toMatch(/[а-яё]/i);
  });

  it.each(['other', null])('is not found for %s', async (userId) => {
    vi.mocked(getCurrentUserId).mockResolvedValue(userId);
    await expect(page({ params })).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('is not found for an id that cannot exist', async () => {
    await expect(
      page({ params: Promise.resolve({ gameId: 'a\x00b' }) })
    ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mocks.svoyakService.assertOwner).not.toHaveBeenCalled();
  });

  it('does not hide a failure', async () => {
    mocks.svoyakService.assertOwner.mockRejectedValue(new Error('no database'));
    await expect(page({ params })).rejects.toThrow('no database');
  });
});

describe('the TV page', () => {
  it("starts in the TV's language, not the browser's", async () =>
    expect((await propsOf(TvPage({ params }))).initialLanguage).toBe('en'));
});

describe('the phone pages', () => {
  it('the game page passes the id and the language only', async () =>
    expect(await propsOf(PhonePage({ params }))).toEqual({
      gameId: 'g1',
      initialLanguage: 'ru',
    }));

  it.each([
    ['abcd', 'ABCD'],
    [undefined, ''],
    [['ab', 'cd'], ''],
    ['x'.repeat(99), 'X'.repeat(20)],
  ])('the join page fills in ?code=%s', async (code, initialCode) =>
    expect(
      await propsOf(JoinPage({ searchParams: Promise.resolve({ code }) }))
    ).toEqual({ initialCode, initialName: '', initialLanguage: 'ru' })
  );

  it.each([
    ['Аня', 'Аня'],
    [['Аня', 'Лена'], ''],
    ['x'.repeat(99), 'x'.repeat(40)],
  ])('the join page fills in ?name=%s', async (name, initialName) =>
    expect(
      await propsOf(JoinPage({ searchParams: Promise.resolve({ name }) }))
    ).toEqual({ initialCode: '', initialName, initialLanguage: 'ru' })
  );
});
