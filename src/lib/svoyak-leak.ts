import {
  MELT_STEP_MS,
  meltedPrice,
  type PublicView,
} from '@application/dtos/svoyak.dto';

type Question = NonNullable<PublicView['question']>;

/** An opening on this screen, and when it showed it, by the screen's own clock. */
export type SeenOpening = { id: string; at: number };

/** The opening during which the price of this question is falling now. */
export const fallingIn = (question: PublicView['question']): string | null =>
  question?.leak && !question.winner ? question.openingId : null;

/**
 * Keeps the first sight of an opening: the same one, read again, must not start
 * the count anew. Only a screen that was loaded late needs the server's time.
 */
export const seeOpening = (
  seen: SeenOpening | null,
  { id, openMs, now }: { id: string; openMs: number; now: number }
): SeenOpening => (seen?.id === id ? seen : { id, at: now - openMs });

/** How often the price has fallen by `now`, earlier openings included. */
export const leakSteps = (
  seen: SeenOpening,
  before: number,
  now: number
): number => Math.floor((before + now - seen.at) / MELT_STEP_MS);

/** `steps` is null until this screen has counted in the opening. */
export const shownPrice = (
  question: Question,
  steps: number | null
): number => {
  const { leak, price } = question;
  if (!leak || fallingIn(question) === null) return price;
  const ms = steps === null ? leak.ms + leak.openMs : steps * MELT_STEP_MS;
  return meltedPrice(leak.full, ms);
};
