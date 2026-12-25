import { readPack } from '@application/dtos/svoyak-pack.dto';
import type {
  ISvoyakRepository,
  PackRecord,
} from '@domain/repositories/svoyak-repository';
import { SvoyakError } from '@domain/svoyak/error';
import { packProblems, type PackContent } from '@domain/svoyak/pack';

const MAX_PACKS = 50;

export type PackSummary = { id: string; title: string; problemCount: number };

/** The content that hosts prepare. Someone else's pack is not found. */
export class SvoyakPackService {
  constructor(
    private readonly repo: ISvoyakRepository,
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
    const { title } = content;
    const pack = { id: packId, ownerId, title, content };
    if (!(await this.repo.updatePack(pack))) throw notFound();
  }

  async remove(ownerId: string, packId: string): Promise<void> {
    this.requireHost(ownerId);
    if (!(await this.repo.deletePack(packId, ownerId))) throw notFound();
  }

  private requireHost(userId: string): void {
    if (!this.mayHost(userId)) throw notFound();
  }
}

const notFound = () => new SvoyakError('notFound', 'Pack not found');

/** The browser has shown every mistake by now, so one code is enough. */
const requireContent = (json: string): PackContent => {
  const { content } = readPack(json);
  if (!content) throw new SvoyakError('packInvalid', 'The pack has mistakes');
  return content;
};
