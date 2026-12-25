import { z } from 'zod';
import type { ClipKind } from '@domain/svoyak/clip';
import { storableLine } from './svoyak-pack.dto';

// The editor imports DTOs only, so it finds these here
export {
  CLIP_HEAD_BYTES,
  clipRefs,
  detectClipType,
  MAX_CLIP_BYTES,
  MAX_CLIP_BYTES_PER_OWNER,
  type ClipContentType,
  type ClipKind,
} from '@domain/svoyak/clip';

/** What the browser says about the file; the server checks it once it is there. */
export const ReserveClipRequestSchema = z.object({
  name: storableLine(255).min(1),
  bytes: z.int().min(1),
  contentType: z.string().max(100),
});
export type ReserveClipRequest = z.infer<typeof ReserveClipRequestSchema>;

export type ReservedClip = { clipId: string; uploadUrl: string };

/** An uploaded file of a pack, for its owner. */
export type ClipView = {
  id: string;
  name: string;
  kind: ClipKind;
  bytes: number;
  url: string;
};

/**
 * A file that the current round of a game uses. Without the name it had on the
 * host's device: that can give an answer away.
 */
export type RoundClip = Pick<ClipView, 'id' | 'kind' | 'url'>;

/** What the editor of a pack starts with. */
export type PackClips = {
  /** Finished uploads of this pack, oldest first. */
  clips: ClipView[];
  /** Taken by all packs of the host. */
  usedBytes: number;
};
