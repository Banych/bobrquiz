import { beforeEach, describe, expect, it } from 'vitest';
import type { ReserveClipRequest } from '@application/dtos/svoyak-clip.dto';
import { SvoyakClipService } from '@application/services/svoyak-clip-service';
import { SvoyakPackService } from '@application/services/svoyak-pack-service';
import { FILES } from '../../domain/svoyak/clip-files';
import { makeCell, makePack } from '../../domain/svoyak/fixtures';
import { InMemoryClipStorage } from './in-memory-clip-storage';
import { InMemorySvoyakRepository } from './in-memory-svoyak-repository';

const HOST = 'host-1';
const OTHER = 'host-2';
const STRANGER = 'nobody';
const MB = 1024 * 1024;
const HOUR = 60 * 60 * 1000;
const NOT_FOUND = { code: 'notFound' };

const MP3: ReserveClipRequest = {
  name: 'melody.mp3',
  bytes: 3 * MB,
  contentType: 'audio/mpeg',
};

let repo: InMemorySvoyakRepository;
let storage: InMemoryClipStorage;
let packs: SvoyakPackService;
let clips: SvoyakClipService;
let packId: string;

const newPack = async (ownerId: string) =>
  (await packs.create(ownerId, JSON.stringify(makePack()))).packId;

/** Reserves, and puts a file where the browser would. */
const upload = async (
  announced: Partial<ReserveClipRequest> = {},
  arrived: { bytes?: number; contentType?: string; head?: Uint8Array } = {}
) => {
  const input = { ...MP3, ...announced };
  const { clipId } = await clips.reserve(HOST, packId, input);
  const path = storage.addresses.at(-1)!;
  const { bytes, contentType } = input;
  storage.files.set(path, { bytes, contentType, head: FILES.mp3, ...arrived });
  return { clipId, path };
};

beforeEach(async () => {
  repo = new InMemorySvoyakRepository();
  storage = new InMemoryClipStorage();
  const mayHost = (userId: string) => [HOST, OTHER].includes(userId);
  let lastId = 0;
  packs = new SvoyakPackService(repo, storage, mayHost);
  clips = new SvoyakClipService(repo, storage, {
    mayHost,
    newId: () => `random-${(lastId += 1)}`,
    now: () => repo.clock,
  });
  packId = await newPack(HOST);
});

describe('reserve', () => {
  it("gives an address in the pack's folder, without the file's name", async () => {
    expect(await clips.reserve(HOST, packId, MP3)).toEqual({
      clipId: expect.any(String),
      uploadUrl: `https://storage.test/upload/${packId}/random-1.mp3`,
    });
    expect(await repo.listReadyClips(packId)).toEqual([]);
  });

  it.each([
    [{ contentType: 'video/quicktime' }, 'clipType'],
    [{ contentType: 'text/html' }, 'clipType'],
    [{ bytes: 25 * MB + 1 }, 'clipTooBig'],
  ])('refuses %o and gives no address', async (over, code) => {
    await expect(
      clips.reserve(HOST, packId, { ...MP3, ...over })
    ).rejects.toMatchObject({ code });
    expect(storage.addresses).toEqual([]);
  });

  it('counts the announced bytes of all packs, up to 400 MB a host', async () => {
    const second = await newPack(HOST);
    const big = { ...MP3, bytes: 25 * MB };
    for (let n = 1; n <= 16; n += 1) {
      await clips.reserve(HOST, n % 2 ? packId : second, big);
    }
    await expect(
      clips.reserve(HOST, packId, { ...MP3, bytes: 1 })
    ).rejects.toMatchObject({ code: 'clipsFull' });
    await clips.reserve(OTHER, await newPack(OTHER), big);
  });

  it('takes at most 200 files a host', async () => {
    const small = { ...MP3, bytes: 1 };
    for (let n = 1; n <= 200; n += 1) await clips.reserve(HOST, packId, small);
    await expect(clips.reserve(HOST, packId, small)).rejects.toMatchObject({
      code: 'clipsFull',
    });
  });

  it('removes what was never finished after 3 hours, and nothing else', async () => {
    const old = await upload();
    const done = await upload();
    await clips.finish(HOST, packId, done.clipId);
    repo.clock += 1;
    const young = await upload();
    repo.clock += 3 * HOUR;

    await clips.reserve(HOST, packId, MP3);
    expect([...storage.files.keys()]).toEqual([done.path, young.path]);
    expect(await repo.findClip(packId, old.clipId)).toBeNull();
    expect(await repo.findClip(packId, done.clipId)).not.toBeNull();
    expect(await repo.findClip(packId, young.clipId)).not.toBeNull();
  });
});

describe('list', () => {
  it('gives the finished clips of the pack, and what all packs take', async () => {
    const done = await upload();
    await clips.finish(HOST, packId, done.clipId);
    await upload();
    const second = await newPack(HOST);
    await clips.reserve(HOST, second, { ...MP3, bytes: MB });
    await clips.reserve(OTHER, await newPack(OTHER), MP3);
    expect(await clips.list(HOST, packId)).toEqual({
      clips: [
        {
          id: done.clipId,
          name: 'melody.mp3',
          kind: 'sound',
          bytes: 3 * MB,
          url: `https://storage.test/public/${done.path}`,
        },
      ],
      usedBytes: 7 * MB,
    });
    expect((await clips.list(HOST, second)).clips).toEqual([]);
  });
});

describe('finish', () => {
  it('makes the clip ready with its real size, also when asked again', async () => {
    const { clipId, path } = await upload({}, { bytes: 2 * MB });
    const view = {
      id: clipId,
      name: 'melody.mp3',
      kind: 'sound',
      bytes: 2 * MB,
      url: `https://storage.test/public/${path}`,
    };
    expect(await clips.finish(HOST, packId, clipId)).toEqual(view);
    expect(await clips.finish(HOST, packId, clipId)).toEqual(view);
    expect(await repo.listReadyClips(packId)).toMatchObject([
      { id: clipId, bytes: 2 * MB, ready: true },
    ]);
  });

  it.each([
    ['more bytes than announced', { bytes: 3 * MB + 1 }, 'clipTooBig'],
    ['another type of file', { head: FILES.html }, 'clipType'],
    ['another accepted type', { head: FILES.mp4 }, 'clipType'],
    ['another declared type', { contentType: 'video/mp4' }, 'clipType'],
    ['an empty file', { bytes: 0, head: FILES.empty }, 'clipType'],
  ])('deletes %s', async (_, arrived, code) => {
    const { clipId } = await upload({}, arrived);
    await expect(clips.finish(HOST, packId, clipId)).rejects.toMatchObject({
      code,
    });
    expect(storage.files.size).toBe(0);
    expect(await repo.findClip(packId, clipId)).toBeNull();
  });

  it('gives the place back when nothing has arrived', async () => {
    const { clipId } = await clips.reserve(HOST, packId, MP3);
    await expect(clips.finish(HOST, packId, clipId)).rejects.toMatchObject({
      code: 'clipMissing',
    });
    expect(await repo.findClip(packId, clipId)).toBeNull();
  });

  it('is not found when the clip was deleted while it was checked', async () => {
    const { clipId } = await upload();
    const inspect = storage.inspect.bind(storage);
    storage.inspect = async (path) => {
      const stored = await inspect(path);
      await clips.remove(HOST, packId, clipId);
      return stored;
    };
    await expect(clips.finish(HOST, packId, clipId)).rejects.toMatchObject(
      NOT_FOUND
    );
  });
});

describe('remove', () => {
  it('deletes the file and the row, finished or not', async () => {
    const done = await upload();
    await clips.finish(HOST, packId, done.clipId);
    const running = await upload();
    await clips.remove(HOST, packId, done.clipId);
    await clips.remove(HOST, packId, running.clipId);
    expect(storage.files.size).toBe(0);
    await expect(clips.remove(HOST, packId, done.clipId)).rejects.toMatchObject(
      NOT_FOUND
    );
  });

  it.each(['clip', 'answerClip'] as const)(
    'refuses while the saved pack uses it as %s',
    async (field) => {
      const { clipId } = await upload();
      await clips.finish(HOST, packId, clipId);
      const pack = makePack();
      pack.rounds[0].themes[0].cells[0] = makeCell(100, {
        [field]: { id: clipId },
      });
      await packs.replace(HOST, packId, JSON.stringify(pack));
      await expect(clips.remove(HOST, packId, clipId)).rejects.toMatchObject({
        code: 'clipInUse',
      });
      expect(storage.files.size).toBe(1);

      await packs.replace(HOST, packId, JSON.stringify(makePack()));
      await clips.remove(HOST, packId, clipId);
      expect(storage.files.size).toBe(0);
    }
  );

  it('keeps the row when storage fails, so that it can be repeated', async () => {
    const { clipId } = await upload();
    storage.isDown = true;
    await expect(clips.remove(HOST, packId, clipId)).rejects.toThrow('down');
    storage.isDown = false;
    await clips.remove(HOST, packId, clipId);
    expect(await repo.findClip(packId, clipId)).toBeNull();
  });
});

describe("someone else's pack or clip", () => {
  it.each([OTHER, STRANGER])('is not found for %s', async (userId) => {
    const { clipId } = await upload();
    for (const call of [
      () => clips.list(userId, packId),
      () => clips.reserve(userId, packId, MP3),
      () => clips.finish(userId, packId, clipId),
      () => clips.remove(userId, packId, clipId),
    ]) {
      await expect(call()).rejects.toMatchObject(NOT_FOUND);
    }
    expect(storage.files.size).toBe(1);
  });

  it('is not found through a pack of their own', async () => {
    const { clipId } = await upload();
    const theirs = await newPack(OTHER);
    for (const call of [
      () => clips.finish(OTHER, theirs, clipId),
      () => clips.remove(OTHER, theirs, clipId),
    ]) {
      await expect(call()).rejects.toMatchObject(NOT_FOUND);
    }
    expect(storage.files.size).toBe(1);
  });
});
