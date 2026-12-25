'use client';

import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import type { TvView } from '@application/dtos/svoyak.dto';
import { isMotionReduced, playMotion, PODIUM_MS } from '@lib/svoyak-motion';
import {
  firstShow,
  isAnswerShown,
  nextShow,
  type Show,
} from '@lib/svoyak-show';
import { playSound, soundOf } from '@lib/svoyak-sound';

/** Follows the game on the TV, and plays what happens on `screen`. */
export function useSvoyakShow(
  view: TvView,
  screen: RefObject<HTMLElement | null>
): Show {
  const [stored, setStored] = useState(() => firstShow(view.public));
  let show = stored;
  // While rendering, so that no state is ever painted without its motion
  if (stored.given !== view.public) {
    show = nextShow(stored, view.public);
    setStored(show);
  }
  const { moment } = show;
  const hasAnswer = isAnswerShown(view);

  useLayoutEffect(() => {
    if (!moment || !screen.current) return;
    const needsAnswer = moment.kind === 'right' || moment.kind === 'reveal';
    if (needsAnswer && !hasAnswer) return;
    return playMotion(screen.current, moment);
  }, [moment, hasAnswer, screen]);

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
