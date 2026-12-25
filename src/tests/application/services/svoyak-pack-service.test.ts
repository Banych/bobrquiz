import { beforeEach, describe, expect, it } from 'vitest';
import { SvoyakPackService } from '@application/services/svoyak-pack-service';
import type { ClipRef } from '@domain/svoyak/pack';
import { makeCell, makePack } from '../../domain/svoyak/fixtures';
import { InMemoryClipStorage } from './in-memory-clip-storage';
import { InMemorySvoyakRepository } from './in-memory-svoyak-repository';

const HOST = 'host-1';
const OTHER = 'host-2';
const STRANGER = 'nobody';

const jsonOf = (title: string) => JSON.stringify({ ...makePack(), title });
const unfinished = (title: string) => {
  const pack = { ...makePack(), title };
  pack.rounds[0].themes[0].cells[0].question = '';
  return JSON.stringify(pack);
};

let service: SvoyakPackService;
let repo: InMemorySvoyakRepository;
let storage: InMemoryClipStorage;

beforeEach(() => {
  repo = new InMemorySvoyakRepository();
  storage = new InMemoryClipStorage();
  service = new SvoyakPackService(repo, storage, (userId) =>
    [HOST, OTHER].includes(userId)
  );
});

describe('SvoyakPackService', () => {
  it('stores a pack and lists it with what is left to fix', async () => {
    const { packId } = await service.create(HOST, jsonOf('First'));
    const second = await service.create(HOST, unfinished('Second'));

    expect(await service.list(HOST)).toEqual([
      { id: second.packId, title: 'Second', problemCount: 1 },
      { id: packId, title: 'First', problemCount: 0 },
    ]);
    expect((await service.get(HOST, packId)).content).toEqual({
      ...makePack(),
      title: 'First',
    });
  });

  it.each(['{nope', '{}', '{"title":"P","rounds":[],"extra":1}'])(
    'refuses %s, and keeps what was stored',
    async (json) => {
      const refusal = { code: 'packInvalid' };
      await expect(service.create(HOST, json)).rejects.toMatchObject(refusal);
      expect(await service.list(HOST)).toEqual([]);

      const { packId } = await service.create(HOST, jsonOf('Kept'));
      await expect(service.replace(HOST, packId, json)).rejects.toMatchObject(
        refusal
      );
      expect((await service.get(HOST, packId)).title).toBe('Kept');
    }
  );

  it('replaces the title and the content', async () => {
    const { packId } = await service.create(HOST, unfinished('Old'));
    await service.replace(HOST, packId, jsonOf('New'));
    expect(await service.list(HOST)).toEqual([
      { id: packId, title: 'New', problemCount: 0 },
    ]);
  });

  it('removes a pack', async () => {
    const { packId } = await service.create(HOST, jsonOf('Pack'));
    await service.remove(HOST, packId);
    expect(await service.list(HOST)).toEqual([]);
    await expect(service.remove(HOST, packId)).rejects.toMatchObject({
      code: 'notFound',
    });
  });

  it.each([OTHER, STRANGER])('hides the pack from %s', async (userId) => {
    const { packId } = await service.create(HOST, jsonOf('Mine'));
    const refusal = { code: 'notFound' };
    await expect(service.get(userId, packId)).rejects.toMatchObject(refusal);
    await expect(
      service.replace(userId, packId, jsonOf('Theirs'))
    ).rejects.toMatchObject(refusal);
    await expect(service.remove(userId, packId)).rejects.toMatchObject(refusal);
    expect(await service.list(userId)).toEqual([]);
    expect((await service.get(HOST, packId)).title).toBe('Mine');
  });

  it('creates nothing for a user who may not host', async () => {
    await expect(
      service.create(STRANGER, jsonOf('Pack'))
    ).rejects.toMatchObject({ code: 'notFound' });
  });

  it('holds 50 packs a host', async () => {
    for (let n = 1; n <= 50; n += 1) await service.create(HOST, jsonOf('Pack'));
    await expect(service.create(HOST, jsonOf('Pack'))).rejects.toMatchObject({
      code: 'tooManyPacks',
    });
    await service.create(OTHER, jsonOf('Pack'));
  });
});

describe('the clips of a pack', () => {
  const jsonWith = (clip: ClipRef) => {
    const pack = makePack();
    pack.rounds[0].themes[0].cells[0] = makeCell(100, { clip });
    return JSON.stringify(pack);
  };
  const addClip = async (
    packId: string,
    contentType: 'audio/mpeg' | 'image/png' = 'audio/mpeg'
  ) => {
    const path = `${packId}/${contentType}`;
    storage.files.set(path, { bytes: 1, contentType, head: new Uint8Array() });
    const clip = await repo.addClip({
      ownerId: HOST,
      packId,
      path,
      contentType,
      bytes: 1,
      name: 'file',
      maxClips: 10,
      maxBytes: 10,
    });
    return clip!.id;
  };
  let packId: string;

  beforeEach(async () => {
    ({ packId } = await service.create(HOST, jsonOf('Pack')));
  });

  it('saves a finished clip with its start and end', async () => {
    const id = await addClip(packId);
    await repo.finishClip(id, 1, new Date(0));
    const clip = { id, from: 12.5, to: 38 };
    await service.replace(HOST, packId, jsonWith(clip));
    const { content } = await service.get(HOST, packId);
    expect(content.rounds[0].themes[0].cells[0].clip).toEqual(clip);
    // Not played in a game yet
    expect(await service.list(HOST)).toMatchObject([{ problemCount: 1 }]);
  });

  it('refuses one that is unknown, unfinished or of another pack', async () => {
    const other = await service.create(HOST, jsonOf('Other'));
    const elsewhere = await addClip(other.packId);
    await repo.finishClip(elsewhere, 1, new Date(0));
    for (const id of ['nope', await addClip(packId), elsewhere]) {
      await expect(
        service.replace(HOST, packId, jsonWith({ id }))
      ).rejects.toMatchObject({ code: 'clipMissing' });
    }
    expect((await service.get(HOST, packId)).title).toBe('Pack');
  });

  it('refuses a start or an end for a picture', async () => {
    const id = await addClip(packId, 'image/png');
    await repo.finishClip(id, 1, new Date(0));
    for (const trim of [{ from: 0 }, { to: 5 }]) {
      await expect(
        service.replace(HOST, packId, jsonWith({ id, ...trim }))
      ).rejects.toMatchObject({ code: 'packInvalid' });
    }
    await service.replace(HOST, packId, jsonWith({ id }));
  });

  it('refuses any clip in a new pack', async () => {
    const id = await addClip(packId);
    await repo.finishClip(id, 1, new Date(0));
    await expect(service.create(HOST, jsonWith({ id }))).rejects.toMatchObject({
      code: 'clipMissing',
    });
  });

  it("does not tell another host about a pack's clips", async () => {
    await expect(
      service.replace(OTHER, packId, jsonWith({ id: 'nope' }))
    ).rejects.toMatchObject({ code: 'notFound' });
  });

  it('deletes the files with the pack, and only for its owner', async () => {
    await addClip(packId);
    const other = await service.create(HOST, jsonOf('Other'));
    await addClip(other.packId);
    await expect(service.remove(OTHER, packId)).rejects.toMatchObject({
      code: 'notFound',
    });
    expect(storage.files.size).toBe(2);

    await service.remove(HOST, packId);
    expect([...storage.files.keys()]).toEqual([`${other.packId}/audio/mpeg`]);
  });

  it('keeps the pack when its files cannot be deleted', async () => {
    await addClip(packId);
    storage.isDown = true;
    await expect(service.remove(HOST, packId)).rejects.toThrow('down');
    expect(await service.list(HOST)).toHaveLength(1);
  });
});
