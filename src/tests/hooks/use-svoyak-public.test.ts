import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PublicView } from '@application/dtos/svoyak.dto';
import { applyState, svoyakPublicKey } from '@hooks/use-svoyak-public';
import { isViewOf } from '@lib/svoyak-live';
import { makeQuestionView, makeView } from '../lib/svoyak-fixtures';

const key = svoyakPublicKey('g1');
let client: QueryClient;

/** A poll whose answer arrives when the test says so. */
const startPoll = () => {
  let arrive: (view: PublicView) => void = () => undefined;
  const response = new Promise<PublicView>((resolve) => {
    arrive = resolve;
  });
  const done = client
    .fetchQuery({ queryKey: key, queryFn: () => response })
    .catch(() => undefined);
  return {
    finish: async (view: PublicView) => {
      arrive(view);
      await done;
      await response;
    },
  };
};

const shown = () => client.getQueryData<PublicView>(key);

beforeEach(() => {
  client = new QueryClient();
});

describe('svoyakPublicKey', () => {
  it('is per game', () => expect(key).toEqual(['svoyak', 'g1', 'public']));
});

describe('applyState', () => {
  it('shows a newer state', async () => {
    client.setQueryData(key, makeView({ version: 4 }));
    await applyState(client, makeView({ version: 5 }));
    expect(shown()?.version).toBe(5);
  });

  it.each([3, 4])('ignores version %i when 4 is shown', async (version) => {
    client.setQueryData(key, makeView({ version: 4 }));
    await applyState(client, makeView({ version, joinCode: 'OLD' }));
    expect(shown()).toEqual(makeView({ version: 4 }));
  });

  it('cancels an older poll in flight, which then changes nothing', async () => {
    client.setQueryData(key, makeView({ version: 4 }));
    const poll = startPoll();
    await applyState(client, makeView({ version: 5 }));
    await poll.finish(makeView({ version: 4, joinCode: 'OLD' }));
    expect(shown()).toEqual(makeView({ version: 5 }));
  });

  it('works before the first poll has answered', async () => {
    const poll = startPoll();
    await applyState(client, makeView({ version: 5 }));
    await poll.finish(makeView({ version: 4 }));
    expect(shown()?.version).toBe(5);
  });

  it('a later poll replaces a forged version 999', async () => {
    client.setQueryData(key, makeView({ version: 4 }));
    await applyState(client, makeView({ version: 999 }));
    expect(shown()?.version).toBe(999);
    await startPoll().finish(makeView({ version: 4 }));
    expect(shown()?.version).toBe(4);
  });

  it('two states at once leave the newer one, in either order', async () => {
    const five = makeView({ version: 5 });
    const six = makeView({ version: 6 });
    await Promise.all([applyState(client, five), applyState(client, six)]);
    expect(shown()?.version).toBe(6);
    client.clear();
    await Promise.all([applyState(client, six), applyState(client, five)]);
    expect(shown()?.version).toBe(6);
  });
});

describe('isViewOf', () => {
  it('accepts the views the server sends', () => {
    expect(isViewOf('g1', makeView())).toBe(true);
    expect(isViewOf('g1', makeQuestionView())).toBe(true);
    const winner = { seatId: 'lena', reactionMs: 300 };
    expect(isViewOf('g1', makeQuestionView({ winner }))).toBe(true);
    const warmUp = makeQuestionView({ theme: null, price: 0, warmUp: true });
    expect(isViewOf('g1', warmUp)).toBe(true);
  });

  // A forged broadcast must not break the page: a poll replaces only its data
  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['null', null],
    ['a text', 'x'],
    ['another game', makeView({ gameId: 'g2' })],
    ['no version', { ...makeView(), version: undefined }],
    ['an endless version', makeView({ version: Infinity })],
    ['no seats', { ...makeView(), seats: undefined }],
    ['a broken seat', { ...makeView(), seats: [null] }],
    [
      'a seat whose name is an object',
      { ...makeView(), seats: [{ id: 'a', name: {}, score: 0 }] },
    ],
    ['a broken theme', { ...makeView(), board: [{}] }],
    [
      'a broken cell',
      { ...makeView(), board: [{ theme: 'x', cells: [null] }] },
    ],
    ['a broken question', { ...makeView(), question: {} }],
    ['a broken winner', makeQuestionView({ winner: 1 as never })],
    // The QR code fails the TV's page on a long code
    ['an endless code', makeView({ joinCode: 'A'.repeat(5000) })],
    ['an endless round name', makeView({ roundName: 'x'.repeat(5000) })],
    ['a round name that is an object', { ...makeView(), roundName: {} }],
    ['a round number that is an object', { ...makeView(), roundNumber: {} }],
    [
      'an endless name',
      makeView({
        seats: [
          {
            id: 'a',
            name: 'x'.repeat(5000),
            score: 0,
            tested: false,
            color: 0,
          },
        ],
      }),
    ],
    [
      'too many seats',
      makeView({ seats: Array(101).fill(makeView().seats[0]) }),
    ],
    [
      'too many themes',
      makeView({ board: Array(21).fill(makeView().board[0]) }),
    ],
    [
      'too many cells',
      makeView({
        board: [
          { theme: 'x', cells: Array(21).fill({ price: 1, used: false }) },
        ],
      }),
    ],
    ['another language', { ...makeView(), tvLanguage: 'fr' }],
    ['another phase', { ...makeView(), phase: 'x' }],
  ])('refuses %s', (_name, payload) =>
    expect(isViewOf('g1', payload)).toBe(false)
  );
});
