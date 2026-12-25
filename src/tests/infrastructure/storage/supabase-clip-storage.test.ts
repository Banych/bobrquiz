import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const bucket = vi.hoisted(() => ({
  createSignedUploadUrl: vi.fn(),
  info: vi.fn(),
  download: vi.fn(),
}));
const from = vi.hoisted(() => vi.fn());

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ storage: { from } }),
}));

import { SupabaseClipStorage } from '@infrastructure/storage/supabase-clip-storage';

const PATH = 'p1/a.mp3';
let storage: SupabaseClipStorage;

beforeEach(() => {
  vi.resetAllMocks();
  from.mockReturnValue(bucket);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://project.supabase.co');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-key');
  storage = new SupabaseClipStorage();
});

afterEach(() => vi.unstubAllEnvs());

/**
 * A file that arrives in parts. Inside Next it is one of two copies unless the
 * request has a signal, and cancelling one copy waits for the other for ever.
 */
const streamOf = (...parts: number[]) => {
  const left = [...parts];
  const stream = new ReadableStream<Uint8Array>(
    {
      pull: (controller) => {
        const size = left.shift();
        if (size === undefined) controller.close();
        else controller.enqueue(new Uint8Array(size).fill(7));
      },
      cancel: () => new Promise(() => undefined),
    },
    { highWaterMark: 0 }
  );
  bucket.download.mockReturnValue({
    asStream: async () => ({ data: stream, error: null }),
  });
};
const signalOfDownload = (): AbortSignal | undefined =>
  bucket.download.mock.calls[0][2]?.signal;

describe('SupabaseClipStorage', () => {
  it('asks for an address that cannot overwrite', async () => {
    bucket.createSignedUploadUrl.mockResolvedValue({
      data: { signedUrl: 'https://upload', path: PATH, token: 't' },
      error: null,
    });
    expect(await storage.createUpload(PATH)).toBe('https://upload');
    expect(from).toHaveBeenCalledWith('svoyak-clips');
    expect(bucket.createSignedUploadUrl).toHaveBeenCalledExactlyOnceWith(PATH);

    bucket.createSignedUploadUrl.mockResolvedValue({
      data: null,
      error: { message: 'no' },
    });
    await expect(storage.createUpload(PATH)).rejects.toThrow('address: no');
  });

  it('builds public addresses in its own bucket', () => {
    expect(storage.getPublicUrl(PATH)).toBe(
      'https://project.supabase.co/storage/v1/object/public/svoyak-clips/p1/a.mp3'
    );
  });

  it('reads the size, the type and only the first 4 KB', async () => {
    bucket.info.mockResolvedValue({
      data: { size: 9000, contentType: 'audio/mpeg' },
      error: null,
    });
    streamOf(3000, 3000, 3000);
    const stored = await storage.inspect(PATH);
    expect(stored).toMatchObject({ bytes: 9000, contentType: 'audio/mpeg' });
    expect(stored?.head).toEqual(new Uint8Array(4096).fill(7));
    expect(bucket.download.mock.calls[0][0]).toBe(PATH);
    expect(signalOfDownload()?.aborted).toBe(true);
  });

  it('reads a file shorter than that', async () => {
    bucket.info.mockResolvedValue({
      data: { size: 5, contentType: 'image/gif' },
      error: null,
    });
    streamOf(2, 3);
    expect((await storage.inspect(PATH))?.head).toHaveLength(5);
  });

  it.each([
    { status: 404, message: 'Object not found' },
    { status: 400, statusCode: '404', message: 'Object not found' },
  ])('is null for a missing file: %o', async (error) => {
    bucket.info.mockResolvedValue({ data: null, error });
    expect(await storage.inspect(PATH)).toBeNull();
  });

  it('does not take another failure for a missing file', async () => {
    const error = { status: 500, statusCode: '500', message: 'broken' };
    bucket.info.mockResolvedValue({ data: null, error });
    await expect(storage.inspect(PATH)).rejects.toThrow('broken');

    bucket.info.mockResolvedValue({
      data: { size: 5, contentType: 'image/gif' },
      error: null,
    });
    bucket.download.mockReturnValue({
      asStream: async () => ({ data: null, error }),
    });
    await expect(storage.inspect(PATH)).rejects.toThrow('broken');
  });
});
