import type {
  ClipView,
  PackClips,
  ReserveClipRequest,
  ReservedClip,
  RoundClip,
} from '@application/dtos/svoyak-clip.dto';
import type {
  IClipStorage,
  StoredClip,
} from '@domain/repositories/clip-storage';
import type {
  ClipRecord,
  GameRecord,
  ISvoyakRepository,
  PackRecord,
} from '@domain/repositories/svoyak-repository';
import {
  clipKind,
  clipPath,
  clipRefs,
  detectClipType,
  isClipContentType,
  MAX_CLIP_BYTES,
  MAX_CLIP_BYTES_PER_OWNER,
  MAX_CLIPS_PER_OWNER,
  UNFINISHED_CLIP_MS,
} from '@domain/svoyak/clip';
import { SvoyakError } from '@domain/svoyak/error';
import { isBeforeStart } from '@domain/svoyak/state';

type Deps = {
  mayHost: (userId: string) => boolean;
  /** Unguessable: whoever has a file's address can open it. */
  newId: () => string;
  now: () => number;
};

/**
 * The uploaded files of a pack. The browser sends a file straight to storage,
 * so a clip counts only after `finish` has looked at what arrived.
 */
export class SvoyakClipService {
  constructor(
    private readonly repo: ISvoyakRepository,
    private readonly storage: IClipStorage,
    private readonly deps: Deps
  ) {}

  /** For the editor: what can be used in this pack, and the space taken. */
  async list(ownerId: string, packId: string): Promise<PackClips> {
    await this.requirePack(ownerId, packId);
    const [clips, usedBytes] = await Promise.all([
      this.repo.listReadyClips(packId),
      this.repo.clipBytes(ownerId),
    ]);
    return { clips: clips.map((clip) => this.toView(clip)), usedBytes };
  }

  /**
   * The files that the current round of a game uses. A clip that was deleted
   * from the pack meanwhile is missing.
   */
  async ofRound({ packId, content, state }: GameRecord): Promise<RoundClip[]> {
    const round = content.rounds[state.round];
    if (packId === null || !round || isBeforeStart(state)) return [];
    const used = new Set(
      clipRefs({ ...content, rounds: [round] }).map(({ id }) => id)
    );
    // The screens ask every 2 s, and most rounds have no clips
    if (used.size === 0) return [];
    const clips = await this.repo.listReadyClips(packId);
    return clips
      .filter(({ id }) => used.has(id))
      .map((clip) => {
        const { id, kind, url } = this.toView(clip);
        return { id, kind, url };
      });
  }

  /** Takes the space and gives the address to send the file to. */
  async reserve(
    ownerId: string,
    packId: string,
    { name, bytes, contentType }: ReserveClipRequest
  ): Promise<ReservedClip> {
    await this.requirePack(ownerId, packId);
    if (!isClipContentType(contentType)) throw wrongType();
    if (bytes > MAX_CLIP_BYTES) throw tooBig();

    await this.discard(
      await this.repo.listUnfinishedClips(ownerId, this.cleanupLimit())
    );

    const path = clipPath(packId, this.deps.newId(), contentType);
    // First, so that a failure here takes no space
    const uploadUrl = await this.storage.createUpload(path);
    const clip = await this.repo.addClip({
      ownerId,
      packId,
      path,
      contentType,
      bytes,
      name,
      maxClips: MAX_CLIPS_PER_OWNER,
      maxBytes: MAX_CLIP_BYTES_PER_OWNER,
    });
    if (!clip) throw new SvoyakError('clipsFull', 'No space left for clips');
    return { clipId: clip.id, uploadUrl };
  }

  /** Checks what arrived; a file that is not as announced is deleted. */
  async finish(
    ownerId: string,
    packId: string,
    clipId: string
  ): Promise<ClipView> {
    await this.requirePack(ownerId, packId);
    const clip = await this.requireClip(packId, clipId);
    if (clip.ready) return this.toView(clip);

    const arrived = asArrived(clip, await this.storage.inspect(clip.path));
    if (arrived instanceof SvoyakError) {
      await this.discard([clip]);
      throw arrived;
    }
    const isFinished = await this.repo.finishClip(
      clip.id,
      arrived.bytes,
      this.cleanupLimit()
    );
    // It was deleted meanwhile, or is about to be
    if (!isFinished) throw notFound();
    return this.toView(arrived);
  }

  /** Also cancels an upload. */
  async remove(ownerId: string, packId: string, clipId: string): Promise<void> {
    await this.requirePack(ownerId, packId);
    const clip = await this.requireClip(packId, clipId);
    if (!(await this.repo.releaseClip(packId, clipId))) {
      throw new SvoyakError('clipInUse', 'The saved pack uses this clip');
    }
    await this.discard([clip]);
  }

  /** Unfinished clips reserved before this are deleted. */
  private cleanupLimit(): Date {
    return new Date(this.deps.now() - UNFINISHED_CLIP_MS);
  }

  /** The files first: when that fails, the rows are there to try again. */
  private async discard(clips: ClipRecord[]): Promise<void> {
    if (clips.length === 0) return;
    await Promise.all(clips.map(({ path }) => this.storage.remove(path)));
    await this.repo.deleteClips(clips.map(({ id }) => id));
  }

  private toView({ id, name, contentType, bytes, path }: ClipRecord): ClipView {
    const url = this.storage.getPublicUrl(path);
    return { id, name, kind: clipKind(contentType), bytes, url };
  }

  private async requirePack(
    ownerId: string,
    packId: string
  ): Promise<PackRecord> {
    if (!this.deps.mayHost(ownerId)) throw notFound();
    const pack = await this.repo.findPack(packId);
    if (pack?.ownerId !== ownerId) throw notFound();
    return pack;
  }

  private async requireClip(
    packId: string,
    clipId: string
  ): Promise<ClipRecord> {
    const clip = await this.repo.findClip(packId, clipId);
    if (!clip) throw notFound();
    return clip;
  }
}

const notFound = () => new SvoyakError('notFound', 'Pack or clip not found');
const wrongType = () => new SvoyakError('clipType', 'Not an accepted type');
const tooBig = () => new SvoyakError('clipTooBig', 'The file is too big');

/** The clip with its real size, or why the file is refused. */
const asArrived = (
  clip: ClipRecord,
  stored: StoredClip | null
): ClipRecord | SvoyakError => {
  if (!stored) return new SvoyakError('clipMissing', 'No file has arrived');
  if (stored.bytes > clip.bytes) return tooBig();
  const isAsAnnounced =
    stored.contentType === clip.contentType &&
    detectClipType(stored.head) === clip.contentType;
  return isAsAnnounced ? { ...clip, bytes: stored.bytes } : wrongType();
};
