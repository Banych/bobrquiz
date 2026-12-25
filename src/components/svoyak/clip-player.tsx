'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import type { ClipView } from '@application/dtos/svoyak-clip.dto';
import { cn } from '@/lib/utils';

/** Two at once would be noise: the next one stops the one before. */
let current: HTMLMediaElement | null = null;

/** So near the end there is nothing left to hear. */
const NEARLY_S = 0.05;

type PlaybackOptions = {
  autoPlay?: boolean;
  /** The second to go on from, when it has played before. */
  spot?: () => number | undefined;
  /** It can be told to play now. */
  onReady?: () => void;
  /** It really plays, after any loading. */
  onStarted?: () => void;
  onStopped?: () => void;
  onMoved?: (seconds: number) => void;
};

/**
 * Plays the part of a sound or a video from `from` to `to`. After the end,
 * "Play" starts it again. Give it a new `key` for another file.
 */
export function useClipPlayback(
  { from = 0, to }: { from?: number; to?: number },
  {
    autoPlay = false,
    spot,
    onReady,
    onStarted,
    onStopped,
    onMoved,
  }: PlaybackOptions = {}
) {
  const media = useRef<HTMLMediaElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState(from);
  const [duration, setDuration] = useState<number | null>(null);
  const [isBroken, setIsBroken] = useState(false);
  const [isRefused, setIsRefused] = useState(false);

  // Often enough to stop at the tenth: `timeupdate` comes 4 times a second
  useEffect(() => {
    if (!isPlaying) return;
    let frame = 0;
    const tick = () => {
      stopAtEnd(media.current, to);
      if (media.current) setPosition(media.current.currentTime);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [isPlaying, to]);

  const seek = (seconds: number) => {
    if (media.current) media.current.currentTime = seconds;
    setPosition(seconds);
  };
  const isOver = (): boolean => {
    const element = media.current;
    if (!element) return false;
    const { ended, currentTime } = element;
    return ended || (to !== undefined && currentTime >= to - NEARLY_S);
  };
  const tellMoved = () => {
    if (media.current) onMoved?.(media.current.currentTime);
  };
  const onStop = () => {
    setIsPlaying(false);
    tellMoved();
    onStopped?.();
  };
  const play = async () => {
    const element = media.current;
    if (!element) return;
    if (isOver() || element.currentTime < from - NEARLY_S) seek(from);
    if (current !== element) current?.pause();
    current = element;
    try {
      await element.play();
    } catch (error) {
      // Another one only says that a pause came first
      if (!(error instanceof DOMException)) return;
      if (error.name === 'NotSupportedError') setIsBroken(true);
      if (error.name === 'NotAllowedError') setIsRefused(true);
    }
  };

  return {
    isPlaying,
    position,
    /** Null until known; infinite when the file does not tell. */
    duration,
    isBroken,
    /** The browser wants a click first. */
    isRefused,
    seek,
    play,
    pause: () => media.current?.pause(),
    isOver,
    restart: () => {
      seek(from);
      return play();
    },
    onBroken: () => setIsBroken(true),
    media: {
      ref: media,
      onPlay: () => {
        setIsPlaying(true);
        setIsRefused(false);
      },
      onPlaying: () => onStarted?.(),
      onPause: onStop,
      onEnded: onStop,
      // Frames stop in a hidden tab, and the sound goes on
      onTimeUpdate: () => {
        stopAtEnd(media.current, to);
        tellMoved();
      },
      onDurationChange: () => setDuration(media.current?.duration ?? null),
      onLoadedMetadata: () => {
        const at = spot?.() ?? from;
        if (at > 0) seek(at);
        if (autoPlay) void play();
        onReady?.();
      },
      onError: () => setIsBroken(true),
    },
  };
}

const stopAtEnd = (
  element: HTMLMediaElement | null,
  to: number | undefined
): void => {
  if (element && to !== undefined && element.currentTime >= to) element.pause();
};

export type ClipPlayback = ReturnType<typeof useClipPlayback>;

/** A clip as large as its box: a sound shows how far it is. */
export function ClipStage({
  clip,
  part: { from = 0, to },
  playback,
  broken,
}: {
  clip: ShownClip;
  part: { from?: number; to?: number };
  playback: ClipPlayback;
  /** Said when it does not play. */
  broken: string;
}) {
  const { isBroken, position, duration } = playback;
  const end = to ?? duration ?? 0;
  const played = end > from ? Math.min(1, (position - from) / (end - from)) : 0;
  return (
    <>
      {isBroken ? (
        <p role="status" className="text-[5cqmin] font-bold">
          {broken}
        </p>
      ) : null}
      <ClipMedia
        clip={clip}
        playback={playback}
        className={cn('h-full w-full', isBroken && 'hidden')}
      />
      {clip.kind === 'sound' && !isBroken ? (
        <div
          aria-hidden
          className="h-[4cqmin] w-3/4 overflow-hidden rounded-full bg-current/25"
        >
          <div
            className="h-full rounded-full bg-current"
            style={{ width: `${Math.max(0, played) * 100}%` }}
          />
        </div>
      ) : null}
    </>
  );
}

/** `name` is what a screen reader says. */
type ShownClip = Pick<ClipView, 'kind' | 'url' | 'name'>;

/** The picture or the video; a sound has nothing to see. */
export function ClipMedia({
  clip: { kind, url, name },
  playback: { media, onBroken },
  className,
}: {
  clip: ShownClip;
  playback: ClipPlayback;
  className?: string;
}) {
  const { ref, onLoadedMetadata, ...events } = media;
  if (kind === 'image') {
    return (
      <div className={cn('relative', className)}>
        <Image
          src={url}
          alt={name}
          fill
          // As the TV shows it; also keeps a GIF moving
          unoptimized
          className="object-contain"
          onError={onBroken}
        />
      </div>
    );
  }
  if (kind === 'sound') {
    return (
      <audio
        ref={ref as React.RefObject<HTMLAudioElement | null>}
        src={url}
        preload="metadata"
        onLoadedMetadata={onLoadedMetadata}
        {...events}
      />
    );
  }
  return (
    <video
      ref={ref as React.RefObject<HTMLVideoElement | null>}
      src={url}
      preload="metadata"
      playsInline
      aria-label={name}
      onLoadedMetadata={({ currentTarget }) => {
        // Sound without a picture: the browser does not know the codec
        if (currentTarget.videoWidth === 0) onBroken();
        else onLoadedMetadata();
      }}
      {...events}
      className={cn('object-contain', className)}
    />
  );
}
