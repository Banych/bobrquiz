'use client';

import { useState } from 'react';
import type { PublicView } from '@application/dtos/svoyak.dto';
import { firstShow, nextShow, type Show } from '@lib/svoyak-show';

/** Follows the game, and tells what has just happened in it. */
export function useSvoyakChanges(game: PublicView): Show {
  const [stored, setStored] = useState(() => firstShow(game));
  if (stored.latest === game) return stored;
  // While rendering, so that no state is ever painted without what led to it
  const show = nextShow(stored, game);
  setStored(show);
  return show;
}
