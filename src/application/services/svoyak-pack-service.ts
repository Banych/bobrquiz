import { readPack } from '@application/dtos/svoyak-pack.dto';
import type { IClipStorage } from '@domain/repositories/clip-storage';
import type {
  ISvoyakRepository,
  PackRecord,
} from '@domain/repositories/svoyak-repository';
import { clipFolder, clipKind, clipRefs } from '@domain/svoyak/clip';
import { SvoyakError } from '@domain/svoyak/error';
import { packProblems, type PackContent } from '@domain/svoyak/pack';

const MAX_PACKS = 50;

export type PackSummary = { id: string; title: string; problemCount: number };

/** The content that hosts prepare. Someone else's pack is not found. */
export class SvoyakPackService {
  constructor(
    private readonly repo: ISvoyakRepository,
    private readonly clipStorage: IClipStorage,
    private readonly mayHost: (userId: string) => boolean
  ) {}

  async list(ownerId: string): Promise<PackSummary[]> {
    if (!this.mayHost(ownerId)) return [];
    const packs = await this.repo.listPacks(ownerId);
    return packs.map(({ id, title, content }) => ({
      id,
      title,
      problemCount: packProblems(content).length,
    }));
  }

  async get(ownerId: string, packId: string): Promise<PackRecord> {
    this.requireHost(ownerId);
    const pack = await this.repo.findPack(packId);
    if (pack?.ownerId !== ownerId) throw notFound();
    return pack;
  }

  async create(ownerId: string, json: string): Promise<{ packId: string }> {
    this.requireHost(ownerId);
    const content = requireContent(json);
    // A clip is uploaded to a pack, so a new one has none
    if (clipRefs(content).length > 0) throw clipMissing();
    const pack = await this.repo.createPack({
      ownerId,
      title: content.title,
      content,
      limit: MAX_PACKS,
    });
    if (!pack)
      throw new SvoyakError('tooManyPacks', `At most ${MAX_PACKS} packs`);
    return { packId: pack.id };
  }

  /** Games that have started keep the content they were started with. */
  async replace(ownerId: string, packId: string, json: string): Promise<void> {
    this.requireHost(ownerId);
    const content = requireContent(json);
    await this.requireClips(ownerId, packId, content);
    const { title } = content;
    const pack = { id: packId, ownerId, title, content };
    const result = await this.repo.updatePack(pack);
    if (result === 'notFound') throw notFound();
    // Deleted since the check above
    if (result === 'clipMissing') throw clipMissing();
  }

  async remove(ownerId: string, packId: string): Promise<void> {
    await this.get(ownerId, packId);
    // First: when this fails, the pack is still there to try again
    await this.clipStorage.removeFolder(clipFolder(packId));
    if (!(await this.repo.deletePack(packId, ownerId))) throw notFound();
  }

  /** Every clip must be a finished upload of this very pack. */
  private async requireClips(
    ownerId: string,
    packId: string,
    content: PackContent
  ): Promise<void> {
    const refs = clipRefs(content);
    if (refs.length === 0) return;
    await this.get(ownerId, packId);
    const clips = new Map(
      (await this.repo.listReadyClips(packId)).map((clip) => [clip.id, clip])
    );
    for (const { id, from, to } of refs) {
      const clip = clips.get(id);
      if (!clip) throw clipMissing();
      const isTrimmed = from !== undefined || to !== undefined;
      if (isTrimmed && clipKind(clip.contentType) === 'image') {
        throw new SvoyakError('packInvalid', 'A picture has no start or end');
      }
    }
  }

  private requireHost(userId: string): void {
    if (!this.mayHost(userId)) throw notFound();
  }
}

const notFound = () => new SvoyakError('notFound', 'Pack not found');
const clipMissing = () =>
  new SvoyakError('clipMissing', 'Not a finished clip of this pack');

/** The browser has shown every mistake by now, so one code is enough. */
const requireContent = (json: string): PackContent => {
  const { content } = readPack(json);
  if (!content) throw new SvoyakError('packInvalid', 'The pack has mistakes');
  return content;
};
