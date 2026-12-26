'use client';

import { useRef, useState } from 'react';
import {
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  HostAction,
  OpenClip,
  PublicView,
  RemoteView,
  SeatChange,
  TvView,
} from '@application/dtos/svoyak.dto';
import { useSvoyakChannel } from '@hooks/use-svoyak-channel';
import {
  gamePath,
  postSvoyak,
  requestCode,
  sendSvoyak,
  svoyakRequest,
} from '@lib/svoyak-api';
import { showNewer } from '@lib/svoyak-live';
import { isSameCell } from '@lib/svoyak-moment';

const POLL_MS = 2000;

type HostScreen = 'tv' | 'remote';
type HostKey = ReturnType<typeof svoyakHostKey>;

export const svoyakHostKey = (gameId: string, screen: HostScreen) =>
  ['svoyak', gameId, screen] as const;

/** One question per theme and price, near enough until the next refetch. */
const isSameQuestion = (a: PublicView, b: PublicView): boolean =>
  a.question !== null &&
  b.question !== null &&
  a.question.theme === b.question.theme &&
  // A doubled price may be the price of another cell
  a.question.special === b.question.special &&
  (a.question.price === b.question.price ||
    // These change their price while they are open
    (['cat', 'melt'].includes(a.question.special ?? '') && isSameCell(a, b)));

/** The writing goes on, or has just been closed. */
const isSameWriting = (a: PublicView, b: PublicView): boolean =>
  a.question?.writing?.askId === b.question?.writing?.askId &&
  b.question?.revealed === false;

const isSameWinner = (a: PublicView, b: PublicView): boolean =>
  a.question?.winner?.seatId === b.question?.winner?.seatId;

/** Whose clip is open changes with the answer; a refetch brings the new one. */
const keptClip = (
  shown: TvView | RemoteView,
  next: PublicView
): OpenClip | null =>
  isSameQuestion(shown.public, next) &&
  shown.public.question?.revealed === next.question?.revealed &&
  shown.public.question?.intro === next.question?.intro
    ? shown.clip
    : null;

/** The TV holds the question's clip in its place until the answer arrives. */
const clipUntilAnswer = (shown: TvView, next: PublicView): OpenClip | null =>
  isSameQuestion(shown.public, next) && next.question?.revealed
    ? shown.clip
    : keptClip(shown, next);

/**
 * The TV's view with a newer public part. Drops what belongs to another
 * question, and an answer that an undo has hidden again.
 */
export const tvWithPublic = (shown: TvView, next: PublicView): TvView => {
  const same = isSameQuestion(shown.public, next);
  const isRevealed = same && next.question?.revealed;
  return {
    public: next,
    questionText: same ? shown.questionText : null,
    answer: isRevealed ? shown.answer : null,
    answerLink: isRevealed ? shown.answerLink : null,
    clip: clipUntilAnswer(shown, next),
    wroteCount: isSameWriting(shown.public, next) ? shown.wroteCount : 0,
    written: isRevealed ? shown.written : [],
    loadAhead: shown.loadAhead,
  };
};

export const remoteWithPublic = (
  shown: RemoteView,
  next: PublicView
): RemoteView => {
  const same = isSameQuestion(shown.public, next);
  const sameOpening =
    same && shown.public.question?.openingId === next.question?.openingId;
  return {
    public: next,
    questionText: same ? shown.questionText : null,
    answer: same ? shown.answer : null,
    note: same ? shown.note : null,
    presses: sameOpening ? shown.presses : [],
    canUndo: shown.canUndo,
    moving: shown.moving,
    slowLastWinner: shown.slowLastWinner,
    clip: keptClip(shown, next),
    hasAnswerLink: same && shown.hasAnswerLink,
    giftPoints: same ? shown.giftPoints : null,
    receivers: same && next.question?.intro ? shown.receivers : [],
    targets:
      sameOpening && isSameWinner(shown.public, next) ? shown.targets : [],
    wroteCount: isSameWriting(shown.public, next) ? shown.wroteCount : 0,
    // An undo may have opened the writing again
    answers:
      isSameWriting(shown.public, next) && !next.question?.writing?.open
        ? shown.answers
        : [],
  };
};

/** Shows the public part of a `state` broadcast; false when it is no news. */
export const applyHostState = <T extends { public: PublicView }>(
  client: QueryClient,
  key: HostKey,
  view: PublicView,
  withPublic: (shown: T, next: PublicView) => T
): Promise<boolean> =>
  showNewer<T>(
    client,
    key,
    view.version,
    (shown) => shown.public.version,
    (shown) => shown && withPublic(shown, view)
  );

function useHostView<T extends { public: PublicView }>(
  gameId: string,
  screen: HostScreen,
  withPublic: (shown: T, next: PublicView) => T
): UseQueryResult<T> {
  const client = useQueryClient();
  const key = svoyakHostKey(gameId, screen);
  const refetch = () => client.invalidateQueries({ queryKey: key });
  useSvoyakChannel(gameId, {
    onState: async (view) => {
      // The winner's name must not wait for the rest of this screen's view
      if (await applyHostState(client, key, view, withPublic)) await refetch();
    },
    onRefresh: () => void refetch(),
  });
  return useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      svoyakRequest<T>(gamePath(gameId, `/${screen}`), { signal }),
    staleTime: 0,
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: 'always',
    retry: false,
    networkMode: 'always',
  });
}

export const useSvoyakTv = (gameId: string) =>
  useHostView<TvView>(gameId, 'tv', tvWithPublic);

export const useSvoyakRemote = (gameId: string) =>
  useHostView<RemoteView>(gameId, 'remote', remoteWithPublic);

type Options = {
  /** Sent by a timer: when the game has moved on, that is fine. */
  quietWhenStale?: boolean;
};

/**
 * The host's taps, one at a time. `from` is the version on the screen when the
 * host tapped; each resolves to whether the server did it, after the remote has
 * read its view again.
 */
export function useSvoyakActions(gameId: string) {
  const client = useQueryClient();
  const isRunning = useRef(false);
  const [busy, setBusy] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const run = async (
    request: () => Promise<unknown>,
    { quietWhenStale = false }: Options = {}
  ): Promise<boolean> => {
    if (isRunning.current) return false;
    isRunning.current = true;
    setBusy(true);
    setErrorCode(null);
    try {
      await request();
      return true;
    } catch (error) {
      const code = requestCode(error);
      if (!(quietWhenStale && code === 'stale')) setErrorCode(code);
      return false;
    } finally {
      await client.invalidateQueries({
        queryKey: svoyakHostKey(gameId, 'remote'),
      });
      isRunning.current = false;
      setBusy(false);
    }
  };

  return {
    busy,
    errorCode,
    act: (from: number, action: HostAction, options?: Options) =>
      run(
        () => postSvoyak(gamePath(gameId, '/actions'), { from, action }),
        options
      ),
    undo: (from: number) =>
      run(() => postSvoyak(gamePath(gameId, '/undo'), { from })),
    changeSeat: (seatId: string, change: SeatChange) =>
      run(() =>
        sendSvoyak(
          'PATCH',
          gamePath(gameId, `/seats/${encodeURIComponent(seatId)}`),
          change
        )
      ),
  };
}
