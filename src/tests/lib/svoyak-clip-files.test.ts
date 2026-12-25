import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createClipFiles } from '@lib/svoyak-clip-files';

type Request = {
  url: string;
  signal: AbortSignal;
  arrive: () => void;
  fail: () => void;
};
let requests: Request[];
const revoke = vi.fn();
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

const makeFiles = () =>
  createClipFiles({
    load: (url, signal) =>
      new Promise((resolve, reject) => {
        requests.push({
          url,
          signal,
          arrive: () => resolve(new Blob([url])),
          fail: () => reject(new Error('offline')),
        });
      }),
    keep: (file) => `blob:${file.size}`,
    revoke,
  });

beforeEach(() => {
  requests = [];
  revoke.mockReset();
});

describe('the files of a round', () => {
  it('load one after another, and play from the net until they are here', async () => {
    const files = makeFiles();
    files.want(['a', 'bb']);
    expect(requests.map(({ url }) => url)).toEqual(['a']);
    expect(files.addressOf('a')).toBe('a');
    requests[0].arrive();
    await settled();
    expect(files.addressOf('a')).toBe('blob:1');
    expect(requests.map(({ url }) => url)).toEqual(['a', 'bb']);
  });

  it('go on after one that failed', async () => {
    const files = makeFiles();
    files.want(['a', 'bb']);
    requests[0].fail();
    await settled();
    expect(files.addressOf('a')).toBe('a');
    expect(requests).toHaveLength(2);
  });

  it('go on after one that hangs', async () => {
    vi.useFakeTimers();
    try {
      const files = makeFiles();
      files.want(['a', 'bb']);
      await vi.advanceTimersByTimeAsync(121_000);
      expect(requests[0].signal.aborted).toBe(true);
      expect(requests.map(({ url }) => url)).toEqual(['a', 'bb']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('of the round before are let go, and those needed again stay', async () => {
    const files = makeFiles();
    files.want(['a', 'bb', 'ccc']);
    requests[0].arrive();
    await settled();
    requests[1].arrive();
    await settled();
    files.want(['bb', 'dddd']);
    expect(revoke.mock.calls).toEqual([['blob:1']]);
    expect(requests[2].signal.aborted).toBe(true);
    expect(files.addressOf('bb')).toBe('blob:2');
    expect(requests.map(({ url }) => url)).toEqual(['a', 'bb', 'ccc', 'dddd']);
  });

  it('do not keep a file that arrives after its round', async () => {
    const files = makeFiles();
    files.want(['a']);
    files.want([]);
    requests[0].arrive();
    await settled();
    expect(files.addressOf('a')).toBe('a');
  });

  it('are all let go when the TV leaves, and can load again', async () => {
    const files = makeFiles();
    files.want(['a']);
    requests[0].arrive();
    await settled();
    files.want([]);
    expect(revoke).toHaveBeenCalledWith('blob:1');
    files.want(['a']);
    expect(requests).toHaveLength(2);
  });
});
