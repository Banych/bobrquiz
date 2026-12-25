'use client';

import { useEffect, useLayoutEffect, type RefObject } from 'react';
import type { TvView } from '@application/dtos/svoyak.dto';
import { useSvoyakChanges } from '@hooks/use-svoyak-changes';
import { isMotionReduced, playMotion, PODIUM_MS } from '@lib/svoyak-motion';
import { isAnswerShown, isReadyToPlay, type Show } from '@lib/svoyak-show';
import { playSound, soundOf } from '@lib/svoyak-sound';

/** Follows the game on the TV, and plays what happens on `screen`. */
export function useSvoyakShow(
  view: TvView,
  screen: RefObject<HTMLElement | null>
): Show {
  const show = useSvoyakChanges(view.public);
  const { moment } = show;
  const isReady = moment !== null && isReadyToPlay(moment, isAnswerShown(view));

  useLayoutEffect(() => {
    if (!moment || !isReady || !screen.current) return;
    return playMotion(screen.current, moment);
  }, [moment, isReady, screen]);

  useEffect(() => {
    const sound = moment && soundOf(moment);
    if (!sound) return;
    if (moment.kind !== 'finished' || isMotionReduced()) {
      void playSound(sound);
      return;
    }
    const timer = setTimeout(() => void playSound(sound), PODIUM_MS);
    return () => clearTimeout(timer);
  }, [moment]);

  return show;
}
