'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  MAX_PRICE,
  type HostAction,
  type Language,
  type OpenClip,
  type PublicSeat,
  type PublicView,
  type RemoteView,
  type SeatChange,
  type SpecialType,
} from '@application/dtos/svoyak.dto';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAutoReturn } from '@hooks/use-auto-return';
import { useMeltedPrice } from '@hooks/use-melted-price';
import { usePageTitle, useSvoyakLanguage } from '@hooks/use-svoyak-language';
import { useSvoyakActions, useSvoyakRemote } from '@hooks/use-svoyak-host';
import { useWakeLock } from '@hooks/use-wake-lock';
import { cn } from '@/lib/utils';
import { requestCode } from '@lib/svoyak-api';
import { gainText, randomCell, rankSeats, scoreText } from '@lib/svoyak-board';
import {
  errorText,
  roundRules,
  svoyakText,
  type SvoyakText,
} from '@lib/svoyak-text';
import { ConfirmButton } from './confirm-button';
import { ALERT, KeyButton, SeatDot } from './key-button';
import { LanguageSwitch } from './language-switch';
import { SeatEditor } from './seat-editor';
import { seatStyle } from './tv-seat-strip';

type RemoteScreenProps = { gameId: string; initialLanguage: Language };

/** The host's phone: runs the game and holds the answers. */
export function RemoteScreen({ gameId, initialLanguage }: RemoteScreenProps) {
  const { language, setLanguage } = useSvoyakLanguage(initialLanguage);
  const text = svoyakText[language];
  const { data: view, error } = useSvoyakRemote(gameId);
  const { act, undo, changeSeat, busy, errorCode } = useSvoyakActions(gameId);
  const autoReturn = useAutoReturn(
    view?.public.version,
    !!view?.clip?.file || !!view?.hasAnswerLink,
    (from) =>
      // Refused when anything was tapped meanwhile, which is what the host wants
      void act(from, { type: 'backToBoard' }, { quietWhenStale: true })
  );
  useWakeLock();
  usePageTitle(`${text.remote.title} — ${text.gameName}`);

  if (!view) {
    return (
      <main
        data-theme="pine"
        lang={language}
        className="flex min-h-dvh flex-col p-4"
      >
        <div className="flex justify-end">
          <LanguageSwitch
            value={language}
            onChange={setLanguage}
            label={text.deviceLanguage}
          />
        </div>
        <div className="m-auto space-y-4 text-center text-xl">
          <p role="status">
            {error ? errorText(language, requestCode(error)) : text.loading}
          </p>
          {error && requestCode(error) === 'signedOut' ? (
            <SignInLink gameId={gameId} text={text} />
          ) : null}
        </div>
      </main>
    );
  }

  const game = view.public;
  const from = game.version;
  const isWarmUp = game.question?.warmUp ?? false;
  const isStarted = game.phase !== 'lobby' && !isWarmUp;
  const run = async (action: HostAction) => {
    autoReturn.stop();
    const done = await act(from, action);
    const isRight =
      action.type === 'changeScores' ||
      (action.type === 'judge' && action.correct);
    if (done && isRight) {
      autoReturn.start(from + 1);
    }
    return done;
  };
  const { moving } = view;
  const controls = { game, text, busy, moving, run, changeSeat };
  const problem = errorCode ?? (error ? requestCode(error) : null);

  return (
    <main
      data-theme="pine"
      lang={language}
      className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-5 px-4 pt-4"
    >
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-black">{text.remote.title}</h1>
          <p className="font-bold tracking-widest">{game.joinCode}</p>
        </div>
        <LanguageSwitch
          value={language}
          onChange={setLanguage}
          label={text.deviceLanguage}
        />
      </header>

      {game.phase === 'finished'
        ? null
        : roundRules(
            // During a question it is too late to count the surprises
            { ...game, surprises: game.question ? 0 : game.surprises },
            text
          ).map(({ name, rule }) => (
            <p key={name}>
              <span className="font-black">{name}. </span>
              {rule}
            </p>
          ))}

      {game.phase === 'lobby' ? <Lobby {...controls} /> : null}
      {game.phase === 'board' ? <Board {...controls} /> : null}
      {game.phase === 'question' ? (
        <Question {...controls} view={view}>
          {autoReturn.secondsLeft !== null ? (
            <div className="space-y-3 rounded-2xl bg-card p-3 pb-4">
              <p>
                {isWarmUp
                  ? text.remote.returningToLobby(autoReturn.secondsLeft)
                  : text.remote.returning(autoReturn.secondsLeft)}
              </p>
              <div className="h-2 overflow-hidden rounded-full bg-pine-down">
                <div
                  className="h-full bg-primary transition-[width] duration-1000 ease-linear motion-reduce:transition-none"
                  style={{ width: `${autoReturn.part * 100}%` }}
                />
              </div>
              <KeyButton
                tone="plain"
                onClick={autoReturn.stop}
                className="h-12 w-full text-base"
              >
                {text.remote.stay}
              </KeyButton>
            </div>
          ) : null}
        </Question>
      ) : null}
      {game.phase === 'roundEnd' ? <RoundEnd {...controls} /> : null}
      {game.phase === 'finished' ? (
        <h2 className="text-2xl font-black">{text.remote.gameOver}</h2>
      ) : null}

      {game.phase === 'lobby' ? null : (
        <Section title={isWarmUp ? text.remote.players : text.scores}>
          {!isStarted || game.phase === 'finished' ? null : (
            <ChooserSelect
              {...controls}
              value={game.chooser}
              onChange={(seatId) => void run({ type: 'setChooser', seatId })}
            />
          )}
          <ol className="space-y-2">
            {rankSeats(game.seats).map((seat) => (
              <SeatRow key={seat.id} {...controls} seat={seat}>
                <span className="font-extrabold tabular-nums">
                  {scoreText(seat.score)}
                </span>
              </SeatRow>
            ))}
          </ol>
        </Section>
      )}

      {isStarted && (game.phase === 'board' || game.phase === 'question') ? (
        <div className="grid grid-cols-2 gap-3">
          <ConfirmButton
            label={text.remote.endRound}
            detail={text.remote.endRoundDetail}
            cancel={text.cancel}
            disabled={busy}
            onConfirm={() => void run({ type: 'endRound' })}
            className="text-base"
          />
          <FinishButton {...controls} />
        </div>
      ) : null}

      {game.phase === 'finished' ? null : (
        <Label className="min-h-11 justify-between gap-3 text-base font-normal">
          {text.remote.slowLastWinner}
          <Checkbox
            checked={view.slowLastWinner}
            disabled={busy}
            onCheckedChange={(checked) =>
              void run({ type: 'setSlowLastWinner', on: checked === true })
            }
            className="size-6"
          />
        </Label>
      )}

      <div className="flex items-center justify-between gap-3">
        <span>{text.remote.tvLanguage}</span>
        <LanguageSwitch
          value={game.tvLanguage}
          onChange={(next) =>
            void run({ type: 'setTvLanguage', language: next })
          }
          label={text.remote.tvLanguage}
          disabled={busy}
        />
      </div>

      <footer className="sticky bottom-0 mt-auto space-y-3 border-t bg-background pt-3 pb-4">
        <p role="alert" className={ALERT}>
          {problem ? errorText(language, problem) : null}
        </p>
        {problem === 'signedOut' ? (
          <SignInLink gameId={gameId} text={text} />
        ) : null}
        <KeyButton
          tone="plain"
          disabled={busy || !view.canUndo}
          onClick={() => {
            autoReturn.stop();
            void undo(from);
          }}
          className="h-12 w-full text-base"
        >
          {text.remote.undo}
        </KeyButton>
      </footer>
    </main>
  );
}

/** Signing in comes back to this remote. */
function SignInLink({ gameId, text }: { gameId: string; text: SvoyakText }) {
  const back = encodeURIComponent(`/host/svoyak/${gameId}/remote`);
  return (
    <KeyButton asChild className="h-12 w-full text-base">
      <a href={`/login?redirect=${back}`}>{text.remote.signIn}</a>
    </KeyButton>
  );
}

type Controls = {
  game: PublicView;
  text: SvoyakText;
  /** A tap is being sent. */
  busy: boolean;
  /** Seats that wait for a new phone. */
  moving: string[];
  /** Resolves to whether the server did it. */
  run: (action: HostAction) => Promise<boolean>;
  changeSeat: (seatId: string, change: SeatChange) => Promise<boolean>;
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-semibold text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

/** A player in a list, with a button for everything the host may change. */
function SeatRow({
  game,
  text,
  busy,
  moving,
  run,
  changeSeat,
  seat,
  children,
}: Controls & { seat: PublicSeat; children: ReactNode }) {
  const { id: seatId, name } = seat;
  const isMoving = moving.includes(seatId);
  return (
    <li className="flex items-center justify-between gap-3 rounded-xl bg-card px-3 py-2">
      <SeatDot seat={seat} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">{name}</p>
        {isMoving ? (
          <p className="text-sm font-semibold">{text.remote.moving}</p>
        ) : null}
      </div>
      {children}
      <SeatEditor
        seat={seat}
        text={text}
        busy={busy}
        isMoving={isMoving}
        hasScore={game.phase !== 'lobby' && !game.question?.warmUp}
        onScore={(score) => run({ type: 'setScore', seatId, score })}
        onChange={(change) => changeSeat(seatId, change)}
        onRemove={() => run({ type: 'removeSeat', seatId })}
      />
    </li>
  );
}

function FinishButton({ text, busy, run }: Controls) {
  return (
    <ConfirmButton
      label={text.remote.finish}
      detail={text.remote.finishDetail}
      cancel={text.cancel}
      disabled={busy}
      onConfirm={() => void run({ type: 'finish' })}
      className="w-full text-base"
    />
  );
}

function RoundEnd(controls: Controls) {
  const { game, text, busy, run } = controls;
  return (
    <div className="space-y-3">
      <h2 className="text-2xl font-black">{text.remote.roundOver}</h2>
      {game.roundNumber < game.roundCount ? (
        <KeyButton
          disabled={busy}
          onClick={() => void run({ type: 'nextRound' })}
          className="h-16 w-full text-lg"
        >
          {text.remote.nextRound}
        </KeyButton>
      ) : null}
      <FinishButton {...controls} />
    </div>
  );
}

function ChooserSelect({
  game,
  text,
  busy,
  value,
  onChange,
}: Controls & { value: string | null; onChange: (seatId: string) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span>{text.remote.chooser}</span>
      <Select
        value={value ?? ''}
        onValueChange={(seatId) => {
          if (seatId) onChange(seatId);
        }}
        disabled={busy || game.seats.length === 0}
      >
        <SelectTrigger
          aria-label={text.remote.chooser}
          className="min-w-0 flex-1 rounded-2xl bg-card text-base font-bold data-[size=default]:h-12"
        >
          <SelectValue placeholder={text.remote.pickChooser} />
        </SelectTrigger>
        <SelectContent>
          {game.seats.map((seat) => (
            <SelectItem
              key={seat.id}
              value={seat.id}
              className="min-h-11 text-base"
            >
              <SeatDot seat={seat} />
              {seat.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Lobby(controls: Controls) {
  const { game, text, busy, run } = controls;
  const [picked, setPicked] = useState<string | null>(null);
  // The picked player may have been removed since
  const chooser = game.seats.find(({ id }) => id === picked);
  const chooserId = chooser?.id ?? null;
  return (
    <Section title={text.remote.players}>
      {game.seats.length === 0 ? <p>{text.remote.noPlayers}</p> : null}
      <ul className="space-y-2">
        {game.seats.map((seat) => (
          <SeatRow key={seat.id} {...controls} seat={seat}>
            <span
              className={cn(
                'max-w-24 shrink-0 text-right text-sm',
                !seat.tested && 'font-semibold'
              )}
            >
              {seat.tested ? text.remote.tested : text.remote.notTested}
            </span>
          </SeatRow>
        ))}
      </ul>
      <ChooserSelect {...controls} value={chooserId} onChange={setPicked} />
      <div className="grid grid-cols-2 gap-3">
        <KeyButton
          tone="plain"
          disabled={busy || game.seats.length === 0}
          onClick={() => void run({ type: 'warmUp' })}
          className="text-base"
        >
          {text.remote.warmUp}
        </KeyButton>
        <KeyButton
          tone="plain"
          disabled={busy || game.seats.length === 0}
          onClick={() => {
            const index = Math.floor(Math.random() * game.seats.length);
            setPicked(game.seats[index].id);
          }}
          className="text-base"
        >
          {text.remote.randomChooser}
        </KeyButton>
      </div>
      <KeyButton
        seat={chooser}
        disabled={busy || chooserId === null}
        onClick={() => {
          if (chooserId) void run({ type: 'start', chooser: chooserId });
        }}
        className="w-full"
      >
        {text.remote.start}
      </KeyButton>
    </Section>
  );
}

function Board({ game, text, busy, run }: Controls) {
  const openRandom = () => {
    const ref = randomCell(game.board);
    if (ref) void run({ type: 'openCell', ...ref });
  };
  return (
    <Section title={text.remote.board}>
      {game.board.map(({ theme, cells }, row) => (
        <div key={row} className="space-y-1">
          <h3 className="font-bold break-words">{theme}</h3>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(3.5rem,1fr))] gap-x-2 gap-y-3 pb-1">
            {cells.map(({ price, used }, column) => (
              <KeyButton
                key={column}
                disabled={busy || used}
                aria-label={
                  used
                    ? `${theme}, ${price}, ${text.remote.played}`
                    : `${theme}, ${price}`
                }
                onClick={() =>
                  void run({ type: 'openCell', theme: row, cell: column })
                }
                // A played key stays pushed in
                className={cn(
                  'h-14 rounded-xl px-1 tabular-nums',
                  price >= 100_000 && 'text-xs',
                  used &&
                    'translate-y-1 bg-pine-down shadow-none disabled:opacity-100'
                )}
              >
                {used ? '' : price}
              </KeyButton>
            ))}
          </div>
        </div>
      ))}
      <KeyButton
        tone="plain"
        disabled={busy}
        onClick={openRandom}
        className="h-14 w-full text-lg"
      >
        {text.remote.randomCell}
      </KeyButton>
    </Section>
  );
}

function Question({
  game,
  text,
  busy,
  run,
  view,
  children,
}: Controls & { view: RemoteView; children: ReactNode }) {
  const { question } = game;
  const price = useMeltedPrice(question);
  if (!question) return null;
  const seatOf = (seatId: string | null | undefined) =>
    game.seats.find(({ id }) => id === seatId);
  const winner = seatOf(question.winner?.seatId);
  /** Also who got a question from the bag, without a press. */
  const answering =
    winner ?? (question.revealed ? undefined : seatOf(question.answerer));
  const chooser = seatOf(game.chooser);
  const { warmUp } = question;
  const special = question.special && text.special[question.special];
  const shown = warmUp
    ? text.warmUp
    : {
        title: `${question.theme} · ${price}`,
        question: view.questionText,
        answer: view.answer,
      };

  return (
    <div className="space-y-4">
      <Section title={shown.title}>
        {special ? (
          <p>
            <span className="text-xl font-black">{special.name}. </span>
            {special.rule}
          </p>
        ) : null}
        <p className="text-lg break-words">{shown.question}</p>
        {/* A gift may have none */}
        {shown.answer || !special ? (
          <div className="rounded-2xl bg-card p-3">
            <p className="text-sm">{text.remote.rightAnswer}</p>
            <p className="text-3xl leading-tight font-black break-words">
              {shown.answer}
            </p>
          </div>
        ) : null}
        {view.note ? (
          <p className="break-words">
            <span className="font-semibold">{text.remote.note}: </span>
            {view.note}
          </p>
        ) : null}
      </Section>

      {view.presses.length > 0 ? (
        <Section title={text.remote.presses}>
          <ol className="list-inside list-decimal">
            {view.presses.map(({ seatId, reactionMs, late }) => {
              const seat = seatOf(seatId);
              return (
                <li
                  key={seatId}
                  className={cn(
                    'py-0.5',
                    seatId === question.winner?.seatId && 'font-bold'
                  )}
                >
                  {seat ? <SeatDot seat={seat} /> : null} {seat?.name} —{' '}
                  {text.seconds(reactionMs)}
                  {late ? ` (${text.remote.late})` : null}
                </li>
              );
            })}
          </ol>
        </Section>
      ) : null}

      {view.clip && !winner ? (
        <ClipKeys clip={view.clip} text={text} busy={busy} run={run} />
      ) : null}

      {answering ? (
        <>
          <p
            style={seatStyle(answering)}
            className="rounded-2xl bg-(--pc) px-3 py-2 text-center text-xl font-extrabold break-words text-pine-ink"
          >
            {text.remote.answers(answering.name)}
          </p>
          <JudgeButtons
            key={`${question.openingId} ${answering.id}`}
            special={question.special}
            targets={game.seats.filter(({ id }) => view.targets.includes(id))}
            text={text}
            busy={busy}
            run={run}
          />
        </>
      ) : question.revealed ? (
        <>
          {children}
          <KeyButton
            disabled={busy}
            onClick={() => void run({ type: 'backToBoard' })}
            className="h-16 w-full text-lg"
          >
            {warmUp ? text.remote.backToLobby : text.remote.backToBoard}
          </KeyButton>
        </>
      ) : question.intro && question.special === 'cat' ? (
        // They come with this screen's own view, a little later than the rest
        view.receivers.length > 0 && (
          <GiveKeys
            seats={game.seats.filter(({ id }) => view.receivers.includes(id))}
            price={question.price}
            text={text}
            busy={busy}
            run={run}
          />
        )
      ) : question.intro ? (
        <KeyButton
          seat={chooser}
          disabled={busy}
          onClick={() => void run({ type: 'showQuestion' })}
          className="h-24 w-full text-2xl"
        >
          {text.remote.showQuestion}
        </KeyButton>
      ) : question.special === 'bonus' ? (
        <GiftKeys
          chooser={chooser}
          points={view.giftPoints}
          text={text}
          busy={busy}
          run={run}
        />
      ) : (
        <>
          {question.openingId ? (
            // As high as the key it replaces: a clip opens the buzzer by itself,
            // and "Nobody knows" must not move under a finger
            <p className="flex h-24 items-center justify-center text-lg font-semibold">
              {text.remote.buzzerOpen}
            </p>
          ) : (
            <KeyButton
              seat={chooser}
              disabled={busy}
              onClick={() => void run({ type: 'openBuzzer' })}
              className="h-24 w-full text-2xl"
            >
              {text.remote.openBuzzer}
            </KeyButton>
          )}
          <KeyButton
            tone="plain"
            disabled={busy}
            onClick={() => void run({ type: 'nobodyKnows' })}
            className="h-14 w-full text-lg"
          >
            {text.remote.nobodyKnows}
          </KeyButton>
        </>
      )}
    </div>
  );
}

/** Prices are usually whole hundreds; a small one changes by tens. */
const stepOf = (price: number): number => (price >= 100 ? 100 : 10);

/** Who gets the question from the bag, and for how much. */
function GiveKeys({
  seats,
  price: fromCell,
  text: { remote },
  busy,
  run,
}: Pick<Controls, 'text' | 'busy' | 'run'> & {
  seats: PublicSeat[];
  price: number;
}) {
  // Else a second tap on the cell would give the question away
  const isReady = useSettled();
  const [price, setPrice] = useState(fromCell);
  const step = stepOf(fromCell);
  // Steps from the cell's own price, so that the way back leads to it
  const lowest = fromCell % step || step;
  return (
    <>
      <Section title={remote.whoGetsIt}>
        <div className="grid grid-cols-2 gap-3">
          {seats.map((seat) => (
            <KeyButton
              key={seat.id}
              seat={seat}
              disabled={busy || !isReady}
              onClick={() =>
                void run({ type: 'giveQuestion', seatId: seat.id, price })
              }
              className="h-auto min-h-16 min-w-0 py-2 break-words"
            >
              <span className="min-w-0 break-words">{seat.name}</span>
            </KeyButton>
          ))}
        </div>
      </Section>
      <Section title={remote.price}>
        <div className="grid grid-cols-[1fr_1.4fr_1fr] items-center gap-3">
          <KeyButton
            tone="plain"
            aria-label={remote.lowerPrice}
            disabled={busy || price <= lowest}
            onClick={() => setPrice(price - step)}
            className="text-2xl"
          >
            −
          </KeyButton>
          <output className="text-center text-2xl font-black tabular-nums">
            {price}
          </output>
          <KeyButton
            tone="plain"
            aria-label={remote.raisePrice}
            disabled={busy || price + step > MAX_PRICE}
            onClick={() => setPrice(price + step)}
            className="text-2xl"
          >
            +
          </KeyButton>
        </div>
      </Section>
    </>
  );
}

/** Who gets the gift and how much, and whether they do. */
function GiftKeys({
  chooser,
  points,
  text,
  busy,
  run,
}: Pick<Controls, 'text' | 'busy' | 'run'> & {
  chooser: PublicSeat | undefined;
  /** Null until this screen's own view has arrived. */
  points: number | null;
}) {
  // Else a second tap on "Show question" would decide it
  const isReady = useSettled();
  const give = (isGiven: boolean) =>
    void run({ type: 'giveGift', give: isGiven });
  return (
    <>
      {chooser && points !== null ? (
        <p
          style={seatStyle(chooser)}
          className="rounded-2xl bg-(--pc) px-3 py-2 text-center text-xl font-extrabold break-words text-pine-ink"
        >
          {chooser.name} {gainText(points)}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <KeyButton
          tone="plain"
          disabled={busy || !isReady}
          onClick={() => give(false)}
          className="h-24 text-2xl"
        >
          {text.noPoints}
        </KeyButton>
        <KeyButton
          tone="good"
          disabled={busy || !isReady || !chooser || points === null}
          onClick={() => give(true)}
          className="h-24 text-2xl"
        >
          {text.remote.givePoints}
        </KeyButton>
      </div>
    </>
  );
}

/** Not while somebody answers: the TV holds the clip then. */
function ClipKeys({
  clip: { file, playing },
  text,
  busy,
  run,
}: Pick<Controls, 'text' | 'busy' | 'run'> & { clip: OpenClip }) {
  if (!file) return <p className="font-semibold">{text.tv.noClip}</p>;
  if (file.kind === 'image') return null;
  const { play, pause, fromStart } = text.packs.clips;
  return (
    <div className="grid grid-cols-2 gap-3">
      <KeyButton
        tone="plain"
        disabled={busy}
        onClick={() => void run({ type: playing ? 'pauseClip' : 'playClip' })}
      >
        {playing ? pause : play}
      </KeyButton>
      <KeyButton
        tone="plain"
        disabled={busy}
        onClick={() => void run({ type: 'restartClip' })}
      >
        {fromStart}
      </KeyButton>
    </div>
  );
}

/** They appear where "Nobody knows" was, maybe under a finger on its way. */
const JUDGE_DELAY_MS = 400;

/** False just after the keys appeared in the place of another one. */
const useSettled = (): boolean => {
  const [isSettled, setIsSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSettled(true), JUDGE_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return isSettled;
};

function JudgeButtons({
  special,
  targets,
  ...controls
}: Pick<Controls, 'text' | 'busy' | 'run'> & {
  special: SpecialType | null;
  targets: PublicSeat[];
}) {
  const [step, setStep] = useState<'judge' | 'choose' | 'judgeAgain'>('judge');
  const { swapWith, flipWhose } = controls.text.remote;
  if (step === 'choose')
    return (
      <ScoreKeys
        // New names are new keys, which wait like the first ones
        key={targets.map(({ id }) => id).join()}
        title={special === 'swap' ? swapWith : flipWhose}
        targets={targets}
        onCancel={() => setStep('judgeAgain')}
        {...controls}
      />
    );
  // Even without anybody to name: the names come a little later than the winner
  const mayChange = special === 'swap' || special === 'flip';
  return (
    <JudgeKeys
      takesFocus={step === 'judgeAgain'}
      onChoose={mayChange ? () => setStep('choose') : null}
      {...controls}
    />
  );
}

/** Focuses keys that took the place of the one that was tapped. */
const useFocusOnMount = (isWanted: boolean) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // A scroll would move the keys under the finger
    if (isWanted) ref.current?.focus({ preventScroll: true });
  }, [isWanted]);
  return ref;
};

function JudgeKeys({
  takesFocus,
  onChoose,
  text,
  busy,
  run,
}: Pick<Controls, 'text' | 'busy' | 'run'> & {
  takesFocus: boolean;
  /** What "Correct" does in a cell that may change scores. */
  onChoose: (() => void) | null;
}) {
  const isReady = useSettled();
  const ref = useFocusOnMount(takesFocus);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="grid grid-cols-2 gap-3 outline-none"
    >
      <KeyButton
        tone="danger"
        disabled={busy || !isReady}
        onClick={() => void run({ type: 'judge', correct: false })}
        className="h-24 text-2xl"
      >
        {text.remote.wrong}
      </KeyButton>
      <KeyButton
        tone="good"
        disabled={busy || !isReady}
        onClick={onChoose ?? (() => void run({ type: 'judge', correct: true }))}
        className="h-24 text-2xl"
      >
        {text.remote.correct}
      </KeyButton>
    </div>
  );
}

/** After "Correct": the winner has named a player, or takes the price. */
function ScoreKeys({
  title,
  targets,
  onCancel,
  text,
  busy,
  run,
}: Pick<Controls, 'text' | 'busy' | 'run'> & {
  title: string;
  targets: PublicSeat[];
  onCancel: () => void;
}) {
  // They appear under the finger that tapped "Correct"
  const isDisabled = !useSettled() || busy;
  const ref = useFocusOnMount(true);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-label={title}
      className="space-y-3 outline-none"
    >
      {/* Above the names, which come later and would push it down */}
      <div className="grid grid-cols-2 gap-3">
        <KeyButton
          tone="plain"
          disabled={isDisabled}
          onClick={onCancel}
          className="h-16 text-lg"
        >
          {text.cancel}
        </KeyButton>
        <KeyButton
          tone="good"
          disabled={isDisabled}
          onClick={() => void run({ type: 'judge', correct: true })}
          className="h-16 text-lg"
        >
          {text.remote.takePrice}
        </KeyButton>
      </div>
      <Section title={title}>
        <div className="grid grid-cols-2 gap-3">
          {targets.map((seat) => (
            <KeyButton
              key={seat.id}
              seat={seat}
              disabled={isDisabled}
              onClick={() =>
                void run({ type: 'changeScores', seatId: seat.id })
              }
              className="h-auto min-h-16 min-w-0 flex-col gap-0 py-2 break-words"
            >
              <span className="max-w-full min-w-0 break-words">
                {seat.name}
              </span>
              <span className="tabular-nums">{scoreText(seat.score)}</span>
            </KeyButton>
          ))}
        </div>
      </Section>
    </div>
  );
}
