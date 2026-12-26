'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type {
  Language,
  PressResult,
  PublicView,
} from '@application/dtos/svoyak.dto';
import { useSvoyakChanges } from '@hooks/use-svoyak-changes';
import { svoyakPublicKey } from '@hooks/use-svoyak-public';
import { isMissing, requestCode, sendPress } from '@lib/svoyak-api';
import {
  afterPress,
  idleClock,
  pressTime,
  releasePress,
  seeOpening,
  touch,
  type BuzzerClock,
} from '@lib/svoyak-buzzer-clock';
import {
  gainOf,
  isWrongIn,
  phoneMessage,
  type PhoneMessage,
} from '@lib/svoyak-phone-message';
import type { StoredSeat } from '@lib/svoyak-seat-store';

/** How the button looks: press it, blocked, this seat answers, or nothing. */
export type ButtonTone = 'go' | 'blocked' | 'won' | 'wait';

/** How a press ended; `openingId` is null for the button test. */
type Ended = { openingId: string | null } & (
  | { result: PressResult }
  | { errorCode: string }
);

/** One phone's button: what it says, and what a touch does. */
export function useSvoyakBuzzer({
  gameId,
  seat,
  view,
  language,
  onSeatMissing,
}: {
  gameId: string;
  seat: StoredSeat;
  view: PublicView;
  language: Language;
  /** The server does not know this seat. */
  onSeatMissing: () => void;
}): {
  message: PhoneMessage;
  tone: ButtonTone;
  /** The last press did not reach the server. */
  errorCode: string | null;
  /** `eventTime` is the pointer event's `timeStamp`. */
  onTouch: (eventTime: number) => void;
} {
  const client = useQueryClient();
  // Two touches can come before the next render, so the ref decides
  const latest = useRef<BuzzerClock>(idleClock);
  const [clock, setClock] = useState<BuzzerClock>(idleClock);
  const [now, setNow] = useState(0);
  const [ended, setEnded] = useState<Ended | null>(null);
  const isTesting = useRef(false);
  const openingId = view.question?.openingId ?? null;
  const { moment } = useSvoyakChanges(view);

  const update = (next: BuzzerClock) => {
    latest.current = next;
    setClock(next);
  };

  // Runs with the render that shows "Press": in a normal effect, a very fast
  // touch could come first and count as an early one
  useLayoutEffect(() => {
    update(seeOpening(latest.current, openingId, performance.now()));
  }, [openingId]);

  useEffect(() => {
    const left = clock.blockedUntil - performance.now();
    if (left <= 0) return;
    const timer = setTimeout(() => setNow(clock.blockedUntil), left);
    return () => clearTimeout(timer);
  }, [clock.blockedUntil]);

  // Outside the lobby, no opening means that no press counts
  const isCurrent =
    ended?.openingId === openingId &&
    (openingId !== null || view.phase === 'lobby');
  const current = isCurrent ? ended : null;
  const result = current && 'result' in current ? current.result : null;
  const message = phoneMessage({
    view,
    seatId: seat.seatId,
    clock,
    now,
    result,
    gain: gainOf(moment, seat.seatId),
    isWrong: isWrongIn(moment, seat.seatId),
    language,
  });

  const send = async (pressed: string | null, reactionMs: number) => {
    // The answer for an opening that is over must not replace a newer one
    const finish = (next: Ended) => {
      if (latest.current.openingId === pressed) setEnded(next);
    };
    setEnded(null);
    try {
      const answer = await sendPress({
        gameId,
        seat,
        openingId: pressed,
        reactionMs,
      });
      if (pressed !== null)
        update(afterPress(latest.current, pressed, answer.result));
      finish({ openingId: pressed, result: answer });
      const shown = client.getQueryData<PublicView>(svoyakPublicKey(gameId));
      // Decided, but the broadcast that names the winner did not get here
      if (
        pressed !== null &&
        shown?.question?.openingId === pressed &&
        !shown.question.winner
      ) {
        await client.invalidateQueries({ queryKey: svoyakPublicKey(gameId) });
      }
    } catch (error) {
      if (pressed !== null) update(releasePress(latest.current, pressed));
      finish({ openingId: pressed, errorCode: requestCode(error) });
      if (isMissing(error)) onSeatMissing();
    }
  };

  const onTouch = (eventTime: number) => {
    if (!message.canTouch) return;
    if (view.phase === 'lobby') {
      if (isTesting.current) return;
      isTesting.current = true;
      void send(null, 0).finally(() => {
        isTesting.current = false;
      });
      return;
    }
    const at = pressTime(eventTime, performance.now());
    const next = touch(latest.current, at);
    update(next.clock);
    // Never back: the timer that ends a block fires only once
    setNow((before) => Math.max(before, performance.now()));
    if (next.send) void send(next.send.openingId, next.send.reactionMs);
  };

  const toneOf = (): ButtonTone => {
    const isWinner =
      view.question?.winner?.seatId === seat.seatId ||
      (view.question?.answerer === seat.seatId && !view.question.revealed) ||
      (result?.result === 'won' && !view.question?.revealed);
    if (view.phase === 'question' && isWinner) return 'won';
    if (!message.canTouch) return 'wait';
    if (view.phase === 'lobby') return 'go';
    if (now < clock.blockedUntil) return 'blocked';
    return openingId === null ? 'wait' : 'go';
  };

  return {
    message,
    tone: toneOf(),
    errorCode: current && 'errorCode' in current ? current.errorCode : null,
    onTouch,
  };
}
