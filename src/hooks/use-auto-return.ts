'use client';

import { useEffect, useEffectEvent, useState } from 'react';

const SECONDS = 5;

type Pending = { version: number; secondsLeft: number };

/**
 * After "Correct" the board comes back by itself. `onTime` gets the version
 * that "Correct" made; a screen that shows a newer one ends the countdown.
 */
export function useAutoReturn(
  shownVersion: number | undefined,
  /** There is something to look at: the host goes on by hand. */
  isOff: boolean,
  onTime: (version: number) => void
): {
  /** Null when nothing is counting down. */
  secondsLeft: number | null;
  /** Part of the time that is left, 0 to 1. */
  part: number;
  start: (version: number) => void;
  stop: () => void;
} {
  const [pending, setPending] = useState<Pending | null>(null);
  const active =
    pending && !isOff && (shownVersion ?? 0) <= pending.version
      ? pending
      : null;

  const tick = useEffectEvent(({ version, secondsLeft }: Pending) => {
    if (secondsLeft > 1) {
      setPending({ version, secondsLeft: secondsLeft - 1 });
      return;
    }
    setPending(null);
    onTime(version);
  });

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => tick(active), 1000);
    return () => clearTimeout(timer);
  }, [active]);

  return {
    secondsLeft: active?.secondsLeft ?? null,
    part: (active?.secondsLeft ?? 0) / SECONDS,
    start: (version) => setPending({ version, secondsLeft: SECONDS }),
    stop: () => setPending(null),
  };
}
