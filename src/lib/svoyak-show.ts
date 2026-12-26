import type { PublicView, TvView } from '@application/dtos/svoyak.dto';
import { momentBetween, type Moment } from './svoyak-moment';

/** Whose colour fills the TV; `gain` once their answer has brought points. */
export type Held = { seatId: string; gain: number | null };

/** What the TV knows beyond the current state of the game. */
export type Show = {
  /** The state on the screen. */
  latest: PublicView;
  /** The state before the moment. */
  before: PublicView | null;
  /** The same object until something else happens, so it is played once. */
  moment: Moment | null;
  held: Held | null;
};

const isSameAnswer = (before: PublicView, next: PublicView): boolean =>
  !!before.question?.revealed &&
  !!next.question?.revealed &&
  before.roundNumber === next.roundNumber &&
  before.question.theme === next.question.theme &&
  before.question.price === next.question.price &&
  // The price that was taken, undone and swapped, all while the TV was away
  before.question.changed.length === next.question.changed.length;

/** The view drops the winner when the answer shows; the TV keeps the colour. */
const heldIn = (
  show: Show | null,
  next: PublicView,
  moment: Moment | null
): Held | null => {
  const { question } = next;
  if (question?.winner) return { seatId: question.winner.seatId, gain: null };
  if (!question?.revealed) return null;
  if (moment?.kind === 'right') {
    const gain = moment.changed ? null : moment.to - moment.from;
    return { seatId: moment.seatId, gain };
  }
  return show && !moment && isSameAnswer(show.latest, next) ? show.held : null;
};

export const firstShow = (game: PublicView): Show => ({
  latest: game,
  before: null,
  moment: null,
  held: heldIn(null, game, null),
});

export const nextShow = (show: Show, given: PublicView): Show => {
  // A lower version is the real game after a forged state, which anybody can
  // broadcast: start again from it, or the TV would wait for that version
  if (given.version < show.latest.version) return firstShow(given);
  const moment = momentBetween(show.latest, given);
  // The same state read again must not end what is being played
  if (given.version === show.latest.version && !moment) {
    return { ...show, latest: given, held: heldIn(show, given, null) };
  }
  return {
    latest: given,
    before: show.latest,
    moment,
    held: heldIn(show, given, moment),
  };
};

/** The answer's text comes a little later than the state that reveals it. */
export const isAnswerShown = ({ public: game, answer }: TvView): boolean =>
  !!game.question?.revealed && (game.question.warmUp || answer !== null);

/** A wrong answer that reveals drains at once, whenever the text arrives. */
export const isReadyToPlay = (moment: Moment, hasAnswer: boolean): boolean =>
  hasAnswer || !['right', 'gift', 'reveal'].includes(moment.kind);
