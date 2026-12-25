import type {
  Language,
  PressResult,
  PublicView,
} from '@application/dtos/svoyak.dto';
import type { BuzzerClock } from './svoyak-buzzer-clock';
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
  language: Language;
};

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

  switch (view.phase) {
    case 'lobby':
      return seat.tested || result?.result === 'tested'
        ? say(text.works, text.worksDetail)
        : say(text.test, text.testDetail, true);
    case 'roundEnd':
      return say(text.roundOver, text.lookAtTv);
    case 'finished':
      return say(text.gameOver, text.lookAtTv);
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
  { view, seatId, clock, now, result, language }: Input,
  say: (title: string, detail?: string, canTouch?: boolean) => PhoneMessage
): PhoneMessage {
  const text = svoyakText[language].phone;
  const { openingId, winner } = question;
  if (question.revealed) return say(text.wait, text.answerShown);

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
    if (!question.mayPress.includes(seatId))
      return say(text.answered, text.answeredDetail);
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
