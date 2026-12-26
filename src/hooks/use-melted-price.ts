'use client';

import { useEffect, useRef, useState } from 'react';
import type { PublicView } from '@application/dtos/svoyak.dto';
import {
  fallingIn,
  leakSteps,
  seeOpening,
  shownPrice,
  type SeenOpening,
} from '@lib/svoyak-leak';

/** Often enough for a price that falls every 5 s. */
const TICK_MS = 200;

/**
 * The price of the open question as it is now. In a `melt` cell it falls while
 * the buzzer is open; the press then fixes it by the winner's own time. A phone
 * counts that from when it showed the button, so this screen counts from when it
 * showed the opening, not from the server's time, which is earlier: else it
 * would fall ahead of the phones, and a press would bring the old price back.
 */
export function useMeltedPrice(question: PublicView['question']): number {
  const falling = fallingIn(question);
  const before = question?.leak?.ms ?? 0;
  const openMs = question?.leak?.openMs ?? 0;
  const seen = useRef<SeenOpening | null>(null);
  const [counted, setCounted] = useState<{ id: string; steps: number } | null>(
    null
  );

  useEffect(() => {
    if (falling === null) return;
    const opening = seeOpening(seen.current, {
      id: falling,
      openMs,
      now: performance.now(),
    });
    seen.current = opening;
    const timer = setInterval(() => {
      const steps = leakSteps(opening, before, performance.now());
      setCounted((last) =>
        last?.id === falling && last.steps === steps
          ? last
          : { id: falling, steps }
      );
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [falling, before, openMs]);

  if (!question) return 0;
  return shownPrice(
    question,
    counted !== null && counted.id === falling ? counted.steps : null
  );
}
