import type { ReactNode } from 'react';
import type {
  PublicSeat,
  PublicView,
  SpecialType,
  TvView,
} from '@application/dtos/svoyak.dto';
import { useMeltedPrice } from '@hooks/use-melted-price';
import type { TvClips } from '@hooks/use-svoyak-tv-clips';
import { cn } from '@/lib/utils';
import { changeText, gainText } from '@lib/svoyak-board';
import type { SvoyakText } from '@lib/svoyak-text';
import { isAnswerShown, type Show } from '@lib/svoyak-show';
import { fitText } from '@lib/svoyak-tv-size';
import { QuestionText } from './question-text';
import { SpecialIcon } from './special-icon';
import { CLIP_HEADING, ClipSpace, TvClip, TvLink } from './tv-clip';
import { SeatStrip, seatStyle } from './tv-seat-strip';

type TvQuestionProps = {
  view: TvView;
  show: Show;
  clips: TvClips;
  text: SvoyakText;
};

/**
 * The question on pine. A press lies over it in the player's colour, so that
 * the colour can flood in and drain away.
 */
export function TvQuestion({ view, show, clips, text }: TvQuestionProps) {
  const { public: game, clip } = view;
  const { question } = game;
  const price = useMeltedPrice(question);
  if (!question) return null;
  if (question.special && question.intro)
    return (
      <SpecialSlide
        special={question.special}
        isNoMinus={game.noMinus}
        text={text}
      />
    );
  const shown = question.warmUp
    ? text.warmUp
    : { question: view.questionText, answer: view.answer };
  const seatOf = (id: string | null | undefined): PublicSeat | undefined =>
    game.seats.find((seat) => seat.id === id);
  const held = seatOf(show.held?.seatId);
  const hasClip = clip !== null;
  const common = { text, questionText: shown.question ?? '', hasClip };

  const hasAnswer = isAnswerShown(view);
  const link = hasAnswer ? view.answerLink : null;
  const { moment, before } = show;
  const past = before?.question?.winner;
  const leaving =
    moment?.kind === 'wrong' && past?.seatId === moment.seatId
      ? seatOf(past.seatId)
      : undefined;
  // Until the answer's text arrives, a right answer or a gift looks as it did: the score
  // counts up only then
  const pressed = question.revealed && before ? before : game;
  const { gift } = question;
  // Named beside who took the points only: alone it reads as a wrong answer
  const robbed = held && seatOf(question.robbed);
  // Has the question from the bag; the clip goes on, so nothing covers it
  const answerer = question.revealed ? undefined : seatOf(question.answerer);
  const answering = held ?? answerer;
  let status = '';
  if (answering) status = text.tv.answers(answering.name);
  else if (question.openingId) status = text.tv.pressNow;
  return (
    <>
      {hasAnswer ? (
        <AnswerSlide
          {...common}
          hasClip={hasClip || link !== null}
          game={game}
          seat={held ?? (gift?.points ? seatOf(gift.seatId) : undefined)}
          answer={shown.answer ?? ''}
          gain={show.held?.gain ?? gift?.points ?? null}
          loss={robbed ? { name: robbed.name, points: -question.price } : null}
          changes={question.changed.flatMap((change) => {
            const name = seatOf(change.seatId)?.name;
            return name ? [`${name} ${changeText(change)}`] : [];
          })}
        />
      ) : (
        <>
          <p role="status" className="sr-only">
            {status}
          </p>
          <Slide
            name="question"
            heading={headingOf(game, text, price)}
            clipPlayers={hasClip ? game.seats.length : null}
            isHidden={held !== undefined}
          >
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden px-[4vmin] text-center text-balance break-words">
              <h1
                className={cn(
                  'max-w-full',
                  hasClip && [
                    clipQuestionSize(common.questionText, false),
                    'max-h-full leading-tight font-extrabold whitespace-pre-line',
                  ]
                )}
              >
                {hasClip ? (
                  common.questionText
                ) : (
                  <QuestionText>{common.questionText}</QuestionText>
                )}
              </h1>
            </div>
            <p
              aria-hidden
              className={cn(
                'flex shrink-0 items-center justify-center leading-tight font-black',
                hasClip
                  ? 'h-[9vmin] text-[6vmin]'
                  : 'my-[2vmin] h-[13vmin] text-[7vmin]'
              )}
            >
              {question.openingId && !held ? text.tv.pressNow : null}
              {question.openingId && !held && question.leak ? (
                <span
                  data-testid="svoyak-melting"
                  className="ml-[3vmin] rounded-[1.6vmin] bg-pine-key px-[2vmin] text-pine-key-ink tabular-nums"
                >
                  {price}
                </span>
              ) : null}
              {answerer ? (
                <span
                  data-testid="svoyak-answerer"
                  style={seatStyle(answerer)}
                  className="max-w-full truncate rounded-[1.6vmin] bg-(--pc) px-[3vmin] py-[0.5vmin] text-pine-ink"
                >
                  {text.tv.answers(answerer.name)}
                </span>
              ) : null}
            </p>
            <SeatStrip
              seats={(gift ? pressed : game).seats}
              label={text.scores}
            />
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
      {clip ? (
        <TvClip
          clip={clip}
          clips={clips}
          isAnswer={hasAnswer}
          isHeld={question.winner !== null || (question.revealed && !hasAnswer)}
          isOnColor={held !== undefined}
          players={game.seats.length}
          text={text}
        />
      ) : null}
      {link && !clip ? (
        <TvLink link={link} players={game.seats.length} text={text} />
      ) : null}
    </>
  );
}

const headingOf = (
  { question }: PublicView,
  text: SvoyakText,
  price = question?.price
): string =>
  !question || question.warmUp
    ? text.warmUp.title
    : [
        question.theme,
        price,
        ...(question.special ? [text.special[question.special].name] : []),
      ].join(' · ');

/** Full screen, before the question: what is different about this cell. */
function SpecialSlide({
  special,
  isNoMinus,
  text,
}: {
  special: SpecialType;
  /** Else "Wrong counts double" would be a lie. */
  isNoMinus: boolean;
  text: SvoyakText;
}) {
  const { name, rule } = text.special[special];
  return (
    <div
      data-m="special"
      className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden bg-background p-[3vmin] text-center"
    >
      <SpecialIcon special={special} className="mb-[3vmin] h-[34vmin]" />
      <h1
        data-m="special-name"
        className="leading-[1.05] font-black tracking-tight"
        style={{ fontSize: fitText(name, 15, 90) }}
      >
        {name}
      </h1>
      <p
        data-m="special-rule"
        className="mt-[2vmin] text-[4.8vmin] leading-tight text-balance"
      >
        {rule}
        {isNoMinus ? (
          <span className="mt-[2vmin] block text-[3.6vmin] font-semibold">
            {text.noMinus.name}. {text.noMinus.rule}
          </span>
        ) : null}
      </p>
    </div>
  );
}

function Slide({
  name,
  heading,
  seat,
  clipPlayers,
  isHidden = false,
  className,
  children,
}: {
  name: 'question' | 'press' | 'drain' | 'answer-slide';
  heading: string;
  /** Whose colour fills it. */
  seat?: PublicSeat;
  /** With a clip, which needs room under the heading: how many players. */
  clipPlayers: number | null;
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
      <p
        className={cn(
          'mb-[2vmin] shrink-0 text-[4.6vmin] leading-tight font-black break-words',
          clipPlayers !== null && CLIP_HEADING
        )}
      >
        {heading}
      </p>
      {clipPlayers === null ? null : <ClipSpace players={clipPlayers} />}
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
  hasClip,
  text,
}: {
  name: 'press' | 'drain';
  game: PublicView;
  seat: PublicSeat;
  reactionMs: number | null;
  questionText: string;
  hasClip: boolean;
  text: SvoyakText;
}) {
  const isDrain = name === 'drain';
  return (
    <Slide
      name={name}
      heading={headingOf(game, text)}
      seat={seat}
      clipPlayers={hasClip ? game.seats.length : null}
      isHidden={isDrain}
      // Gone already; only its motion shows it once more
      className={isDrain ? '[clip-path:circle(0)]' : undefined}
    >
      <div className="flex min-h-0 flex-1 items-center justify-between gap-[4vmin] px-[3vmin]">
        <p
          data-m="name"
          data-testid={isDrain ? undefined : 'svoyak-winner'}
          className="min-w-0 truncate leading-[1.2] font-black tracking-tight"
          style={{ fontSize: fitText(seat.name, hasClip ? 12 : 27, 76) }}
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
          hasClip
            ? clipQuestionSize(questionText, true)
            : smallQuestionSize(questionText),
          'shrink-0 overflow-hidden px-[6vmin] text-center leading-tight font-bold text-balance break-words whitespace-pre-line',
          hasClip ? 'mb-[1.5vmin] max-h-[10vmin]' : 'max-h-[38vmin] pb-[3vmin]'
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

/** Below a clip, where the winner's name leaves room for three lines. */
const clipQuestionSize = ({ length }: string, isPressed: boolean): string => {
  if (length > 300) return isPressed ? 'text-[2vmin]' : 'text-[2.6vmin]';
  if (length > 90) return isPressed ? 'text-[2.7vmin]' : 'text-[3.8vmin]';
  return isPressed ? 'text-[4vmin]' : 'text-[5vmin]';
};

/** Below a clip. */
const barAnswerSize = ({ length }: string): string => {
  if (length > 100) return 'text-[3.2vmin]';
  return length > 40 ? 'text-[5vmin]' : 'text-[9vmin]';
};

function AnswerSlide({
  game,
  seat,
  questionText,
  hasClip,
  answer,
  gain,
  loss,
  changes,
  text,
}: {
  game: PublicView;
  seat: PublicSeat | undefined;
  questionText: string;
  hasClip: boolean;
  answer: string;
  /** 0 for a gift without points. */
  gain: number | null;
  /** Of the player who was robbed. */
  loss: { name: string; points: number } | null;
  /** Scores that were swapped or turned over, with their players. */
  changes: string[];
  text: SvoyakText;
}) {
  const points = [
    seat && gain ? `${seat.name} ${gainText(gain)}` : null,
    gain === 0 ? text.noPoints : null,
    loss && `${loss.name} ${gainText(loss.points)}`,
    ...changes,
  ]
    .filter(Boolean)
    .join(' · ');
  // A gift may have no answer: then the points are what everybody waits for
  const title = answer || points;
  return (
    <Slide
      name="answer-slide"
      heading={headingOf(game, text)}
      seat={seat}
      clipPlayers={hasClip ? game.seats.length : null}
    >
      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden px-[4vmin] text-center text-balance break-words',
          hasClip ? 'gap-[0.5vmin]' : 'gap-[2.5vmin]'
        )}
      >
        {/* A clip takes its place */}
        {hasClip ? null : (
          <p
            className={cn(
              smallQuestionSize(questionText),
              'max-h-[30vmin] min-h-0 max-w-full overflow-hidden leading-tight font-semibold whitespace-pre-line'
            )}
          >
            {questionText}
          </p>
        )}
        {answer ? (
          <p className="shrink-0 text-[3.5vmin] leading-tight opacity-80">
            {text.tv.rightAnswer}
          </p>
        ) : null}
        <h1
          data-m="answer"
          className={cn(
            hasClip ? barAnswerSize(title) : answerSize(title),
            'max-w-full shrink-0 leading-[1.05] font-black tracking-tight'
          )}
        >
          {title}
        </h1>
        {answer && points ? (
          <p className="line-clamp-2 max-w-full shrink-0 text-[4.6vmin] leading-tight font-bold text-balance">
            {points}
          </p>
        ) : null}
      </div>
      <SeatStrip seats={game.seats} label={text.scores} winnerId={seat?.id} />
    </Slide>
  );
}
