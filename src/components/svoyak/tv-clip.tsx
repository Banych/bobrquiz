'use client';

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { OpenClip } from '@application/dtos/svoyak.dto';
import type { TvClips } from '@hooks/use-svoyak-tv-clips';
import { cn } from '@/lib/utils';
import type { SvoyakText } from '@lib/svoyak-text';
import { shouldPlay } from '@lib/svoyak-tv-clip';
import { ClipStage, useClipPlayback } from './clip-player';

/** The signal for a right answer is over by then. */
const ANSWER_DELAY_MS = 1000;

type TvClipProps = {
  clip: OpenClip;
  clips: TvClips;
  /** Of the answer, else of the question. */
  isAnswer: boolean;
  /** Somebody answers, or the answer is on its way. */
  isHeld: boolean;
  /** Lies on a player's colour. */
  isOnColor: boolean;
  text: SvoyakText;
};

/**
 * The open clip, over the slides: it stays where it is while a player's colour
 * comes and goes behind it. The slides leave `CLIP_SPACE` free for it.
 */
export function TvClip(props: TvClipProps) {
  const { clip, isOnColor, text } = props;
  return (
    <div
      data-m="clip"
      className={cn(
        'pointer-events-none absolute inset-x-[7vmin] top-[11vmin] z-[5] flex h-[48vmin] animate-in items-center justify-center duration-300 fade-in motion-reduce:animate-none',
        isOnColor && 'text-pine-ink'
      )}
    >
      {clip.file ? (
        // A new start plays from the start, whatever the last one did
        <OpenFile key={clip.startId} {...props} file={clip.file} />
      ) : (
        <p role="status" className="text-[5vmin] font-bold">
          {text.tv.noClip}
        </p>
      )}
    </div>
  );
}

/** As high as the heading and the clip above need it. */
export const CLIP_HEADING = 'h-[6vmin] truncate';
export const ClipSpace = (): ReactNode => (
  <div aria-hidden className="h-[48vmin] shrink-0" />
);

function OpenFile({
  clip: { startId, playing, from, to },
  file: { kind, url },
  clips,
  isAnswer,
  isHeld,
  text,
}: TvClipProps & { file: NonNullable<OpenClip['file']> }) {
  // Not changed when the loaded file arrives: that would start it again
  const [address] = useState(() => clips.addressOf(url));
  const [isLoaded, setIsLoaded] = useState(false);
  const [isDelayed, setIsDelayed] = useState(isAnswer);
  const wasPlaying = useRef(playing);
  const part = { from, to };
  const playback = useClipPlayback(part, {
    spot: () => clips.spotOf(startId),
    onReady: () => setIsLoaded(true),
    onStarted: () => clips.onStarted(startId),
    onMoved: (seconds) => clips.onMoved(startId, seconds),
  });

  useEffect(() => {
    if (!isDelayed) return;
    const timer = setTimeout(() => setIsDelayed(false), ANSWER_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isDelayed]);

  const isBlocked = isHeld || clips.isWaiting || isDelayed;
  const follow = useEffectEvent(() => {
    const isAgain = playing && !wasPlaying.current;
    wasPlaying.current = playing;
    const isOver = playback.isOver();
    if (shouldPlay({ playing, isHeld: isBlocked, isOver, isAgain })) {
      void playback.play();
    } else {
      playback.pause();
    }
  });
  useEffect(() => {
    if (isLoaded) follow();
  }, [isLoaded, playing, isBlocked]);

  const names = text.packs.clips[isAnswer ? 'answer' : 'question'];
  return (
    <ClipStage
      clip={{ kind, url: address, name: names[kind] }}
      part={part}
      playback={playback}
      broken={text.tv.noClip}
    />
  );
}
