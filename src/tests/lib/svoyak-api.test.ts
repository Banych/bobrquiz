import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanLine,
  joinGame,
  reportClipStarted,
  requestCode,
  sendPress,
  svoyakRequest,
  SvoyakRequestError,
} from '@lib/svoyak-api';

const fetchMock = vi.fn<typeof fetch>();
const wait = vi.fn(async () => undefined);

const answer = (status: number, body: unknown) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
  });

const press = () =>
  sendPress(
    {
      gameId: 'g1',
      seat: { seatId: 's1', token: 't1' },
      openingId: 'o1',
      reactionMs: 310,
    },
    wait
  );

const sentBodies = () =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));

beforeEach(() => {
  fetchMock.mockReset();
  wait.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('svoyakRequest', () => {
  it.each([
    [409, { code: 'stale', error: 'x' }, 'stale'],
    [500, '<html>', 'unknown'],
    [502, 'null', 'unknown'],
  ])(
    'tells a refusal apart by status and code: %i',
    async (status, body, code) => {
      fetchMock.mockResolvedValue(answer(status, body));
      await expect(svoyakRequest('/x')).rejects.toMatchObject({ status, code });
    }
  );

  it('gives a lost connection a code of its own', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(svoyakRequest('/x')).rejects.toMatchObject({
      status: 0,
      code: 'noConnection',
    });
  });

  it('gives up on an answer that never comes', async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementation(
        (_path, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError'))
            );
          })
      );
      const refused = expect(svoyakRequest('/x')).rejects.toMatchObject({
        code: 'noConnection',
      });
      await vi.advanceTimersByTimeAsync(8000);
      await refused;
    } finally {
      vi.useRealTimers();
    }
  });

  it("ends with its caller's signal", async () => {
    fetchMock.mockImplementation(async (_path, init) => {
      if (init?.signal?.aborted) throw new DOMException('x', 'AbortError');
      return answer(200, {});
    });
    await expect(
      svoyakRequest('/x', { signal: AbortSignal.abort() })
    ).rejects.toMatchObject({ code: 'noConnection' });
  });

  it('requestCode reads the code of any error', () => {
    expect(requestCode(new SvoyakRequestError(409, 'stale'))).toBe('stale');
    expect(requestCode(new Error('x'))).toBe('unknown');
  });
});

describe('sendPress', () => {
  it('retries twice with the reaction time of the original touch', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(answer(500, {}))
      .mockResolvedValueOnce(answer(200, { result: 'won' }));

    await expect(press()).resolves.toEqual({ result: 'won' });

    expect(wait).toHaveBeenCalledTimes(2);
    expect(sentBodies()).toEqual(
      Array(3).fill({ seatId: 's1', openingId: 'o1', reactionMs: 310 })
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/svoyak/games/g1/press');
    expect(new Headers(init?.headers).get('x-seat-token')).toBe('t1');
  });

  it('gives up after the second retry', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(press()).rejects.toMatchObject({ code: 'noConnection' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('asks again when the game was busy: the press is stored by then', async () => {
    fetchMock
      .mockResolvedValueOnce(answer(400, { code: 'busy' }))
      .mockResolvedValueOnce(answer(200, { result: 'late' }));
    await expect(press()).resolves.toEqual({ result: 'late' });
  });

  it.each([
    [404, 'notFound'],
    [429, 'rateLimited'],
    [400, 'badInput'],
  ])('does not retry a %i', async (status, code) => {
    fetchMock.mockResolvedValue(answer(status, { code }));
    await expect(press()).rejects.toMatchObject({ status, code });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('reportClipStarted', () => {
  it('is sent again when it got lost: the buzzer waits for it', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(answer(200, { ok: true }));
    await reportClipStarted('g1', 7, 'c1', wait);
    const action = { type: 'clipStarted', startId: 'c1' };
    expect(sentBodies()).toEqual(Array(2).fill({ from: 7, action }));
    expect(fetchMock.mock.calls[0][0]).toBe('/api/svoyak/games/g1/actions');
  });
});

describe('cleanLine', () => {
  it('turns a pasted tab or line break into a space', () =>
    expect(cleanLine(' Аня\tи\r\nПетя\x00 ')).toBe('Аня и Петя'));

  it('keeps joined emoji', () => expect(cleanLine('👨‍👩‍👧')).toBe('👨‍👩‍👧'));
});

describe('joinGame', () => {
  it('sends a clean code and name', async () => {
    fetchMock.mockResolvedValue(
      answer(200, { gameId: 'g1', seatId: 's1', token: 't1' })
    );
    await joinGame(' ab\tcd ', 'Аня\tП.');
    expect(sentBodies()).toEqual([{ joinCode: 'ABCD', name: 'Аня П.' }]);
  });
});
