import type { OpenClip } from '@application/dtos/svoyak.dto';

export const shouldPlay = ({
  playing,
  isHeld,
  isOver,
  isAgain,
}: {
  /** By the host's keys. */
  playing: boolean;
  /** Somebody answers, or the answer is on its way. */
  isHeld: boolean;
  isOver: boolean;
  /** The host has just tapped Play. */
  isAgain: boolean;
}): boolean => playing && !isHeld && (!isOver || isAgain);

/**
 * The start that a TV which has just been loaded must not play: it doesn't know
 * how far the clip was, so it waits for the host.
 */
export const clipToPause = (clip: OpenClip | null): string | null =>
  clip?.playing && clip.file && clip.file.kind !== 'image'
    ? clip.startId
    : null;

/** Until the server has paused it, or the host has started it again. */
export const stillWaits = (waiting: string, clip: OpenClip | null): boolean =>
  clip?.startId === waiting && clip.playing;
