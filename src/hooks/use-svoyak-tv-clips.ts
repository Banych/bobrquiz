'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { TvView } from '@application/dtos/svoyak.dto';
import { gamePath, postSvoyak, reportClipStarted } from '@lib/svoyak-api';
import { createClipFiles } from '@lib/svoyak-clip-files';
import { clipToPause, stillWaits } from '@lib/svoyak-tv-clip';

export type TvClips = {
  /** The TV was loaded while the clip was open: the host starts it. */
  isWaiting: boolean;
  /** The loaded file, or else where it is on the net. */
  addressOf: (url: string) => string;
  /** The second it has come to; kept while its slide is away. */
  spotOf: (startId: string) => number | undefined;
  onMoved: (startId: string, seconds: number) => void;
  /** It can be heard or seen now. */
  onStarted: (startId: string) => void;
  onStopped: (startId: string) => void;
};

/** The host still has "Open buzzer" and the keys of the clip. */
const notSent = (error: unknown) =>
  console.warn('[svoyak] the server was not told about a clip', error);

/** What the TV remembers of the clips, and tells the server about them. */
export function useSvoyakTvClips(gameId: string, view: TvView) {
  const { clip, loadAhead } = view;
  const [files] = useState(() => createClipFiles());
  const [waiting, setWaiting] = useState(() => clipToPause(clip));
  if (waiting !== null && !stillWaits(waiting, clip)) setWaiting(null);
  const spots = useRef(new Map<string, number>());
  const started = useRef(new Set<string>());

  const heard = useRef<string | null>(null);
  const from = view.public.version;

  const pauseOpenOne = useEffectEvent(() => {
    if (waiting === null) return;
    const action = { type: 'pauseClip' };
    postSvoyak(gamePath(gameId, '/actions'), { from, action }).catch(notSent);
  });
  useEffect(() => pauseOpenOne(), []);

  // A new array comes with every view
  const wanted = loadAhead.join('\n');
  useEffect(() => {
    files.want(wanted ? wanted.split('\n') : []);
  }, [files, wanted]);
  useEffect(() => () => files.want([]), [files]);

  const clips: TvClips = {
    isWaiting: waiting !== null,
    addressOf: files.addressOf,
    spotOf: (startId) => spots.current.get(startId),
    onMoved: (startId, seconds) => void spots.current.set(startId, seconds),
    onStarted: (startId) => {
      heard.current = startId;
      if (started.current.has(startId)) return;
      started.current.add(startId);
      // Only a question's clip opens the buzzer
      if (!view.public.question?.revealed) {
        reportClipStarted(gameId, from, startId).catch(notSent);
      }
    },
    onStopped: (startId) => {
      if (heard.current === startId) heard.current = null;
    },
  };
  /** A signal would sound over it. */
  const isPlaying = (): boolean =>
    clip !== null && heard.current === clip.startId;
  return { clips, isPlaying };
}
