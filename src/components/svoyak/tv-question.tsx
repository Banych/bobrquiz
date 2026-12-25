import type { ReactNode } from 'react';
import type {
  PublicSeat,
  PublicView,
  TvView,
} from '@application/dtos/svoyak.dto';
import { cn } from '@/lib/utils';
import type { SvoyakText } from '@lib/svoyak-text';
import { isAnswerShown, type Show } from '@lib/svoyak-show';
import { fitText } from '@lib/svoyak-tv-size';
import { QuestionText } from './question-text';
import { SeatStrip, seatStyle } from './tv-seat-strip';

type TvQuestionProps = { view: TvView; show: Show; text: SvoyakText };

/**
 * The question on pine. A press lies over it in the player's colour, so that
 * the colour can flood in and drain away.
 */
export function TvQuestion({ view, show, text }: TvQuestionProps) {
  const { public: game } = view;
  const { question } = game;
  if (!question) return null;
  const shown = question.warmUp
    ? text.warmUp
    : { question: view.questionText, answer: view.answer };
  const seatOf = (id: string | undefined): PublicSeat | undefined =>
    game.seats.find((seat) => seat.id === id);
  const held = seatOf(show.held?.seatId);
  const common = { text, questionText: shown.question ?? '' };

  const hasAnswer = isAnswerShown(view);
  const { moment, before } = show;
  const past = before?.question?.winner;
  const leaving =
    moment?.kind === 'wrong' && past?.seatId === moment.seatId
      ? seatOf(past.seatId)
      : undefined;
  // Until the answer's text arrives, a right answer looks as it did: the score
  // counts up only then
  const pressed = question.revealed && before ? before : game;
  let status = '';
  if (held) status = text.tv.answers(held.name);
  else if (question.openingId) status = text.tv.pressNow;
  return (
    <>
      {hasAnswer ? (
        <AnswerSlide
          {...common}
          game={game}
          seat={held}
          answer={shown.answer ?? ''}
          gain={show.held?.gain ?? null}
        />
      ) : (
        <>
          <p role="status" className="sr-only">
            {status}
          </p>
          <Slide
            name="question"
            heading={headingOf(game, text)}
            isHidden={held !== undefined}
          >
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden px-[4vmin] text-center text-balance break-words">
              <h1 className="max-w-full">
                <QuestionText>{common.questionText}</QuestionText>
              </h1>
            </div>
            <p
              aria-hidden
              className="my-[2vmin] flex h-[13vmin] shrink-0 items-center justify-center text-[7vmin] leading-tight font-black"
            >
              {question.openingId && !held ? text.tv.pressNow : null}
            </p>
            <SeatStrip seats={game.seats} label={text.scores} />
          </Slide>
        </>
      )}
      {held && !hasAnswer ? (
        <PressSlide
          {...common}
          name="press"
          game={pressed}
          seat={held}
          reactionMs={pressed.question?.winner?.reactionMs ?? null}
        />
      ) : null}
      {/* Also over an answer: the last wrong one reveals it */}
      {leaving && past && before ? (
        <PressSlide
          {...common}
          name="drain"
          game={before}
          seat={leaving}
          reactionMs={past.reactionMs}
        />
      ) : null}
    </>
  );
}

const headingOf = ({ question }: PublicView, text: SvoyakText): string =>
  !question || question.warmUp
    ? text.warmUp.title
    : `${question.theme} · ${question.price}`;

function Slide({
  name,
  heading,
  seat,
  isHidden = false,
  className,
  children,
}: {
  name: 'question' | 'press' | 'drain' | 'answer-slide';
  heading: string;
  /** Whose colour fills it. */
  seat?: PublicSeat;
  isHidden?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-m={name}
      aria-hidden={isHidden || undefined}
      style={seat && seatStyle(seat)}
      className={cn(
        'absolute inset-0 flex flex-col overflow-hidden p-[3vmin]',
        seat ? 'bg-(--pc) text-pine-ink' : 'bg-background',
        className
      )}
    >
      <p className="mb-[2vmin] shrink-0 text-[4.6vmin] leading-tight font-black break-words">
        {heading}
      </p>
      {children}
    </div>
  );
}

function PressSlide({
  name,
  game,
  seat,
  reactionMs,
  questionText,
  text,
}: {
  name: 'press' | 'drain';
  game: PublicView;
  seat: PublicSeat;
  reactionMs: number | null;
  questionText: string;
  text: SvoyakText;
}) {
  const isDrain = name === 'drain';
  return (
    <Slide
      name={name}
      heading={headingOf(game, text)}
      seat={seat}
      isHidden={isDrain}
      // Gone already; only its motion shows it once more
      className={isDrain ? '[clip-path:circle(0)]' : undefined}
    >
      <div className="flex min-h-0 flex-1 items-center justify-between gap-[4vmin] px-[3vmin]">
        <p
          data-m="name"
          data-testid={isDrain ? undefined : 'svoyak-winner'}
          className="min-w-0 truncate leading-[1.2] font-black tracking-tight"
          style={{ fontSize: fitText(seat.name, 27, 76) }}
        >
          {seat.name}
        </p>
        {reactionMs === null ? null : (
          <p className="shrink-0 text-[4vmin] font-semibold tabular-nums">
            {text.seconds(reactionMs)}
          </p>
        )}
      </div>
      <p
        className={cn(
          smallQuestionSize(questionText),
          'max-h-[38vmin] shrink-0 overflow-hidden px-[6vmin] pb-[3vmin] text-center leading-tight font-bold text-balance break-words whitespace-pre-line'
        )}
      >
        {questionText}
      </p>
      <SeatStrip seats={game.seats} label={text.scores} winnerId={seat.id} />
    </Slide>
  );
}

const smallQuestionSize = ({ length }: string): string => {
  if (length > 500) return 'text-[2.4vmin]';
  return length > 200 ? 'text-[3.2vmin]' : 'text-[4.6vmin]';
};

/** Answers have up to 200 letters. */
const answerSize = ({ length }: string): string => {
  if (length > 100) return 'text-[4.5vmin]';
  if (length > 40) return 'text-[8vmin]';
  return length > 14 ? 'text-[11vmin]' : 'text-[17vmin]';
};

function AnswerSlide({
  game,
  seat,
  questionText,
  answer,
  gain,
  text,
}: {
  game: PublicView;
  seat: PublicSeat | undefined;
  questionText: string;
  answer: string;
  gain: number | null;
  text: SvoyakText;
}) {
  return (
    <Slide name="answer-slide" heading={headingOf(game, text)} seat={seat}>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[2.5vmin] overflow-hidden px-[4vmin] text-center text-balance break-words">
        <p
          className={cn(
            smallQuestionSize(questionText),
            'max-h-[30vmin] min-h-0 max-w-full overflow-hidden leading-tight font-semibold whitespace-pre-line'
          )}
        >
          {questionText}
        </p>
        <p className="shrink-0 text-[3.5vmin] leading-tight opacity-80">
          {text.tv.rightAnswer}
        </p>
        <h1
          data-m="answer"
          className={cn(
            answerSize(answer),
            'max-w-full shrink-0 leading-[1.05] font-black tracking-tight'
          )}
        >
          {answer}
        </h1>
        {seat && gain !== null ? (
          <p className="max-w-full shrink-0 truncate text-[4.6vmin] leading-tight font-bold">
            {seat.name} +{gain}
          </p>
        ) : null}
      </div>
      <SeatStrip seats={game.seats} label={text.scores} winnerId={seat?.id} />
    </Slide>
  );
}
