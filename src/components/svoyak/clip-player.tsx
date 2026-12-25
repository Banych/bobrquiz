'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import type { ClipView } from '@application/dtos/svoyak-clip.dto';
import { cn } from '@/lib/utils';

/** Two at once would be noise: the next one stops the one before. */
let current: HTMLMediaElement | null = null;

/** So near the end there is nothing left to hear. */
const NEARLY_S = 0.05;

/**
 * Plays the part of a sound or a video from `from` to `to`. After the end,
 * "Play" starts it again. Give it a new `key` for another file.
 */
export function useClipPlayback(
  { from = 0, to }: { from?: number; to?: number },
  autoPlay = false
) {
  const media = useRef<HTMLMediaElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState(from);
  const [duration, setDuration] = useState<number | null>(null);
  const [isBroken, setIsBroken] = useState(false);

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
  const play = async () => {
    const element = media.current;
    if (!element) return;
    const at = element.currentTime;
    const isPast = element.ended || (to !== undefined && at >= to - NEARLY_S);
    if (isPast || at < from - NEARLY_S) seek(from);
    if (current !== element) current?.pause();
    current = element;
    try {
      await element.play();
    } catch (error) {
      // Others only say that it did not start: a pause, or a rule of the browser
      if (error instanceof DOMException && error.name === 'NotSupportedError') {
        setIsBroken(true);
      }
    }
  };

  return {
    isPlaying,
    position,
    /** Null until known; infinite when the file does not tell. */
    duration,
    isBroken,
    seek,
    play,
    pause: () => media.current?.pause(),
    restart: () => {
      seek(from);
      return play();
    },
    onBroken: () => setIsBroken(true),
    media: {
      ref: media,
      onPlay: () => setIsPlaying(true),
      onPause: () => setIsPlaying(false),
      onEnded: () => setIsPlaying(false),
      // Frames stop in a hidden tab, and the sound goes on
      onTimeUpdate: () => stopAtEnd(media.current, to),
      onDurationChange: () => setDuration(media.current?.duration ?? null),
      onLoadedMetadata: () => {
        if (from > 0) seek(from);
        if (autoPlay) void play();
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

/** The picture or the video; a sound has nothing to see. */
export function ClipMedia({
  clip: { kind, url, name },
  playback: { media, onBroken },
  className,
}: {
  clip: ClipView;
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
