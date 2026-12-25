import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clipTypeOf, deleteClip, uploadClip } from '@lib/svoyak-clip-upload';
import { FILES } from '../domain/svoyak/clip-files';

const MB = 1024 * 1024;
const CLIP = {
  id: 'c1',
  name: 'melody.mp3',
  kind: 'sound',
  bytes: 8,
  url: 'u',
};
const CLIPS = '/api/svoyak/packs/p1/clips';

/** Does nothing by itself: each test plays the network. */
class FakeRequest {
  static last: FakeRequest;
  upload: { onprogress?: (event: { loaded: number; total: number }) => void } =
    {};
  onload = () => {};
  onerror = () => {};
  onabort = () => {};
  status = 0;
  sent: unknown;
  headers: Record<string, string> = {};
  address: string[] = [];
  constructor() {
    FakeRequest.last = this;
  }
  open(...address: string[]) {
    this.address = address;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.sent = body;
  }
  abort() {
    this.onabort();
  }
  answer(status: number) {
    this.status = status;
    this.onload();
  }
}

const fetchMock = vi.fn<typeof fetch>();
const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status });
const calls = () =>
  fetchMock.mock.calls.map(([path, init]) => `${init?.method} ${path}`);

const fileOf = (head: Uint8Array, name = 'melody.mp3') =>
  new File([new Uint8Array(head)], name);
const onProgress = vi.fn();
let controller: AbortController;
/** Up to the moment when the file is on its way. */
const start = async () => {
  const before = FakeRequest.last;
  const result = uploadClip('p1', fileOf(FILES.mp3), {
    signal: controller.signal,
    onProgress,
  });
  // Looked at by each test; this only keeps Node from complaining before that
  result.catch(() => undefined);
  await vi.waitFor(() => expect(FakeRequest.last).not.toBe(before));
  return { result, request: FakeRequest.last };
};

beforeEach(() => {
  controller = new AbortController();
  onProgress.mockReset();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (path, init) => {
    if (init?.method === 'DELETE') return answer(200, { ok: true });
    return String(path).endsWith('/ready')
      ? answer(200, CLIP)
      : answer(200, { clipId: 'c1', uploadUrl: 'https://storage.test/up' });
  });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('XMLHttpRequest', FakeRequest);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('clipTypeOf', () => {
  it('goes by the first bytes, not by the name', async () => {
    expect(await clipTypeOf(fileOf(FILES.mp4, 'x.mp3'))).toBe('video/mp4');
  });

  it.each([
    ['an iPhone MOV', FILES.mov],
    ['HTML named .mp3', FILES.html],
    ['an empty file', FILES.empty],
  ])('refuses %s', async (_, head) => {
    await expect(clipTypeOf(fileOf(head))).rejects.toMatchObject({
      code: 'clipType',
    });
  });

  it('refuses one byte over 25 MB', async () => {
    const sized = (size: number) =>
      new Blob([
        new Uint8Array(FILES.mp3),
        new Uint8Array(size - FILES.mp3.length),
      ]);
    expect(await clipTypeOf(sized(25 * MB))).toBe('audio/mpeg');
    await expect(clipTypeOf(sized(25 * MB + 1))).rejects.toMatchObject({
      code: 'clipTooBig',
    });
  });
});

describe('uploadClip', () => {
  it('takes a place, sends the file, and has it checked', async () => {
    const { result, request } = await start();
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      name: 'melody.mp3',
      bytes: FILES.mp3.length,
      contentType: 'audio/mpeg',
    });
    expect(request.address).toEqual(['PUT', 'https://storage.test/up']);
    expect(request.headers).toEqual({
      'content-type': 'audio/mpeg',
      'cache-control': 'max-age=31536000',
    });
    request.upload.onprogress?.({ loaded: 2, total: 8 });
    expect(onProgress).toHaveBeenCalledWith(0.25);
    request.answer(200);
    expect(await result).toEqual(CLIP);
    expect(calls()).toEqual([`POST ${CLIPS}`, `POST ${CLIPS}/c1/ready`]);
  });

  it('asks the server for nothing when the file does not fit', async () => {
    const upload = uploadClip('p1', fileOf(FILES.mov), {
      signal: controller.signal,
      onProgress,
    });
    await expect(upload).rejects.toMatchObject({ code: 'clipType' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['is refused by storage', (r: FakeRequest) => r.answer(400), 'unknown'],
    ['breaks off', (r: FakeRequest) => r.onerror(), 'uploadLost'],
    ['is cancelled', () => controller.abort(), 'cancelled'],
  ])('gives the place back when it %s', async (_, happen, code) => {
    const { result, request } = await start();
    happen(request);
    await expect(result).rejects.toMatchObject({ code });
    expect(calls()).toEqual([`POST ${CLIPS}`, `DELETE ${CLIPS}/c1`]);
  });

  it('gives the place back when cancelled before the file is sent', async () => {
    fetchMock.mockImplementationOnce(async () => {
      controller.abort();
      return answer(200, {
        clipId: 'c1',
        uploadUrl: 'https://storage.test/up',
      });
    });
    const before = FakeRequest.last;
    const upload = uploadClip('p1', fileOf(FILES.mp3), {
      signal: controller.signal,
      onProgress,
    });
    await expect(upload).rejects.toMatchObject({ code: 'cancelled' });
    expect(FakeRequest.last).toBe(before);
    expect(calls().at(-1)).toBe(`DELETE ${CLIPS}/c1`);
  });

  it('stops after 30 s without progress, not after 30 s', async () => {
    vi.useFakeTimers();
    const { result, request } = await start();
    await vi.advanceTimersByTimeAsync(29_000);
    request.upload.onprogress?.({ loaded: 1, total: 8 });
    await vi.advanceTimersByTimeAsync(29_000);
    expect(calls()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(result).rejects.toMatchObject({ code: 'uploadLost' });
    expect(calls().at(-1)).toBe(`DELETE ${CLIPS}/c1`);
  });

  it('can be cancelled while the server checks the file', async () => {
    const { result, request } = await start();
    fetchMock.mockReturnValueOnce(new Promise(() => undefined));
    request.answer(200);
    await vi.waitFor(() => expect(calls().at(-1)).toMatch(/ready$/));
    controller.abort();
    await expect(result).rejects.toMatchObject({ code: 'cancelled' });
    expect(calls().at(-1)).toBe(`DELETE ${CLIPS}/c1`);
  });

  it('asks for the check once more when no answer came', async () => {
    const { result, request } = await start();
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    request.answer(200);
    expect(await result).toEqual(CLIP);
    expect(calls().filter((call) => call.endsWith('/ready'))).toHaveLength(2);
  });

  it.each([
    [400, 'clipType', 'clipType'],
    [404, 'notFound', 'clipMissing'],
  ])('tells why the check failed: %i %s', async (status, sent, code) => {
    const { result, request } = await start();
    fetchMock.mockResolvedValueOnce(answer(status, { code: sent }));
    request.answer(200);
    await expect(result).rejects.toMatchObject({ code });
    expect(calls().at(-1)).toBe(`DELETE ${CLIPS}/c1`);
  });
});

describe('deleteClip', () => {
  it('is done when the server does not know the clip', async () => {
    fetchMock.mockResolvedValueOnce(answer(404, { code: 'notFound' }));
    await expect(deleteClip('p1', 'c1')).resolves.toBeUndefined();
  });

  it('passes on that the saved pack uses it', async () => {
    fetchMock.mockResolvedValueOnce(answer(409, { code: 'clipInUse' }));
    await expect(deleteClip('p1', 'c1')).rejects.toMatchObject({
      code: 'clipInUse',
    });
  });
});
