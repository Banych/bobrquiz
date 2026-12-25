import { beforeEach, describe, expect, it } from 'vitest';
import { SvoyakPackService } from '@application/services/svoyak-pack-service';
import { makePack } from '../../domain/svoyak/fixtures';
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

beforeEach(() => {
  service = new SvoyakPackService(new InMemorySvoyakRepository(), (userId) =>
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
