import type {
  Language,
  PressResult,
  PublicView,
} from '@application/dtos/svoyak.dto';
import { gainText, rankSeats, scoreText } from './svoyak-board';
import type { BuzzerClock } from './svoyak-buzzer-clock';
import type { Moment } from './svoyak-moment';
import { svoyakText } from './svoyak-text';

export type PhoneMessage = {
  title: string;
  /** Empty when the title says it all. */
  detail: string;
  /** A touch means something now, if only that it was too early. */
  canTouch: boolean;
};

type Input = {
  view: PublicView;
  seatId: string;
  clock: BuzzerClock;
  now: number;
  /** Of this seat's press in the current opening, or of the button test. */
  result: PressResult | null;
  /** What this seat's answer has just brought; 0 when nothing was judged. */
  gain?: number;
  language: Language;
};

/** What the last moment brought this seat, in points. */
export const gainOf = (moment: Moment | null, seatId: string): number =>
  (moment?.kind === 'right' || moment?.kind === 'wrong') &&
  moment.seatId === seatId
    ? moment.to - moment.from
    : 0;

/** What the button of one phone says. */
export function phoneMessage(input: Input): PhoneMessage {
  const { view, seatId, result, language } = input;
  const text = svoyakText[language].phone;
  const say = (title: string, detail = '', canTouch = false) => ({
    title,
    detail,
    canTouch,
  });

  const seat = view.seats.find(({ id }) => id === seatId);
  if (!seat) return say(text.removed, text.removedDetail);

  const place = () =>
    text.place(
      rankSeats(view.seats).find(({ id }) => id === seatId)?.place ?? 1
    );

  switch (view.phase) {
    case 'lobby':
      return seat.tested || result?.result === 'tested'
        ? say(text.works, text.worksDetail)
        : say(text.test, text.testDetail, true);
    case 'roundEnd':
      return say(place(), `${text.roundOver}. ${text.lookAtTv}`);
    case 'finished':
      return say(place(), `${text.gameOver}. ${text.lookAtTv}`);
    case 'board': {
      if (view.chooser === seatId)
        return say(text.yourTurn, text.yourTurnDetail);
      const chooser = view.seats.find(({ id }) => id === view.chooser);
      return say(
        text.wait,
        chooser ? text.chooses(chooser.name) : text.lookAtTv
      );
    }
    case 'question':
      return view.question
        ? questionMessage(view.question, input, say)
        : say(text.wait, text.lookAtTv);
  }
}

function questionMessage(
  question: NonNullable<PublicView['question']>,
  { view, seatId, clock, now, result, gain = 0, language }: Input,
  say: (title: string, detail?: string, canTouch?: boolean) => PhoneMessage
): PhoneMessage {
  const { phone: text, special: specials, noPoints } = svoyakText[language];
  const { openingId, winner, gift } = question;
  const special = question.special && specials[question.special];
  const nameOf = (id: string | null) =>
    view.seats.find((seat) => seat.id === id)?.name;
  // Too early means nothing yet: these can't be pressed
  if (special && question.intro) return say(special.name, special.rule);
  if (special && gift) {
    if (gift.points === 0) return say(special.name, noPoints);
    const points = gainText(gift.points);
    if (gift.seatId === seatId) return say(points, special.name);
    const name = nameOf(gift.seatId);
    return say(special.name, name ? `${name} ${points}` : text.lookAtTv);
  }
  if (special && question.special === 'bonus' && !question.revealed) {
    if (view.chooser === seatId) return say(text.giftForYou, text.lookAtTv);
    const name = nameOf(view.chooser);
    return say(special.name, name ? text.giftFor(name) : text.lookAtTv);
  }
  if (question.revealed) {
    if (question.robbed === seatId)
      return say(text.robbed, gainText(-question.price));
    if (gain > 0) return say(text.right, `+${gain}`);
    if (gain < 0) return say(text.wrong, scoreText(gain));
    return say(text.wait, text.answerShown);
  }

  if (winner?.seatId === seatId || (!winner && result?.result === 'won')) {
    return say(
      text.answerAloud,
      question.warmUp ? text.warmUp : text.forPrice(question.price)
    );
  }
  // The answer to a press can arrive before the state that names the winner
  const first = winner
    ? view.seats.find(({ id }) => id === winner.seatId)?.name
    : result?.winnerName;
  const lost =
    result?.result === 'lost' && result.behindMs !== undefined
      ? text.faster(result.behindMs)
      : result?.result === 'late'
        ? text.late
        : '';
  if (first) return say(text.wasFirst(first), lost);
  if (lost) return say(text.wait, lost);

  if (openingId !== null) {
    if (!question.mayPress.includes(seatId)) {
      return gain < 0
        ? say(text.wrong, `${scoreText(gain)}. ${text.answeredDetail}`)
        : say(text.answered, text.answeredDetail);
    }
    if (clock.pressedOpening === openingId) {
      return say(text.pressed, text.pressedDetail);
    }
  }
  if (now < clock.blockedUntil) return say(text.tooEarly, text.blocked, true);
  const slowed = question.slowed === seatId ? text.slowed : '';
  if (openingId !== null) return say(text.press, slowed, true);
  const details = [text.waitForBuzzer, slowed].filter(Boolean);
  return say(text.wait, details.join('. '), true);
}
