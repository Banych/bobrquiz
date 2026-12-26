'use client';

import { useEffect, useRef, useState } from 'react';
import {
  MELT_STEP_MS,
  meltedPrice,
  type PublicView,
} from '@application/dtos/svoyak.dto';

/** Often enough for a price that falls every 5 s. */
const TICK_MS = 200;

type Opening = { id: string; at: number };

/**
 * The price of the open question as it is now. In a `melt` cell it falls while
 * the buzzer is open; the press then fixes it by the winner's own time. A phone
 * counts that from when it showed the button, so this screen counts from when it
 * showed the opening, not from the server's time, which is earlier: else it
 * would fall ahead of the phones, and a press would bring the old price back.
 */
export function useMeltedPrice(question: PublicView['question']): number {
  const leak = question?.leak ?? null;
  const openingId = question?.openingId ?? null;
  const isFalling = leak !== null && openingId !== null && !question?.winner;
  const before = leak?.ms ?? 0;
  const openMs = leak?.openMs ?? 0;
  /** By this screen's own clock. */
  const opening = useRef<Opening | null>(null);
  const [passed, setPassed] = useState<{ id: string; steps: number } | null>(
    null
  );

  useEffect(() => {
    if (!isFalling) return;
    // Only a screen that was loaded late needs the server's time
    if (opening.current?.id !== openingId)
      opening.current = { id: openingId, at: performance.now() - openMs };
    const started = opening.current.at;
    const timer = setInterval(() => {
      const ms = before + performance.now() - started;
      const steps = Math.floor(ms / MELT_STEP_MS);
      setPassed((last) =>
        last?.id === openingId && last.steps === steps
          ? last
          : { id: openingId, steps }
      );
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [isFalling, openingId, before, openMs]);

  if (!question) return 0;
  if (!leak || !isFalling) return question.price;
  return meltedPrice(
    leak.full,
    passed?.id === openingId ? passed.steps * MELT_STEP_MS : before + openMs
  );
}
