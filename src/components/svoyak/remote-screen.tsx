'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type {
  HostAction,
  Language,
  PublicSeat,
  PublicView,
  RemoteView,
  SeatChange,
} from '@application/dtos/svoyak.dto';
import { Button } from '@/components/ui/button';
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
import { usePageTitle, useSvoyakLanguage } from '@hooks/use-svoyak-language';
import { useSvoyakActions, useSvoyakRemote } from '@hooks/use-svoyak-host';
import { useWakeLock } from '@hooks/use-wake-lock';
import { cn } from '@/lib/utils';
import { requestCode } from '@lib/svoyak-api';
import { randomCell, rankSeats, scoreText } from '@lib/svoyak-board';
import { errorText, svoyakText, type SvoyakText } from '@lib/svoyak-text';
import { ConfirmButton } from './confirm-button';
import { LanguageSwitch } from './language-switch';
import { SeatEditor } from './seat-editor';

type RemoteScreenProps = { gameId: string; initialLanguage: Language };

/** The host's phone: runs the game and holds the answers. */
export function RemoteScreen({ gameId, initialLanguage }: RemoteScreenProps) {
  const { language, setLanguage } = useSvoyakLanguage(initialLanguage);
  const text = svoyakText[language];
  const { data: view, error } = useSvoyakRemote(gameId);
  const { act, undo, changeSeat, busy, errorCode } = useSvoyakActions(gameId);
  const autoReturn = useAutoReturn(
    view?.public.version,
    (from) =>
      // Refused when anything was tapped meanwhile, which is what the host wants
      void act(from, { type: 'backToBoard' }, { quietWhenStale: true })
  );
  useWakeLock();
  usePageTitle(`${text.remote.title} — ${text.gameName}`);

  if (!view) {
    return (
      <main lang={language} className="flex min-h-dvh flex-col p-4">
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
    if (done && action.type === 'judge' && action.correct) {
      autoReturn.start(from + 1);
    }
    return done;
  };
  const { moving } = view;
  const controls = { game, text, busy, moving, run, changeSeat };
  const problem = errorCode ?? (error ? requestCode(error) : null);

  return (
    <main
      lang={language}
      className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-5 px-4 pt-4"
    >
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold">{text.remote.title}</h1>
          <p className="font-mono tracking-widest">{game.joinCode}</p>
        </div>
        <LanguageSwitch
          value={language}
          onChange={setLanguage}
          label={text.deviceLanguage}
        />
      </header>

      {game.phase === 'lobby' ? <Lobby {...controls} /> : null}
      {game.phase === 'board' ? <Board {...controls} /> : null}
      {game.phase === 'question' ? (
        <Question {...controls} view={view}>
          {autoReturn.secondsLeft !== null ? (
            <div className="space-y-2 rounded-md border p-3">
              <p>
                {isWarmUp
                  ? text.remote.returningToLobby(autoReturn.secondsLeft)
                  : text.remote.returning(autoReturn.secondsLeft)}
              </p>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary transition-[width] duration-1000 ease-linear motion-reduce:transition-none"
                  style={{ width: `${autoReturn.part * 100}%` }}
                />
              </div>
              <Button
                variant="outline"
                onClick={autoReturn.stop}
                className="h-12 w-full text-base"
              >
                {text.remote.stay}
              </Button>
            </div>
          ) : null}
        </Question>
      ) : null}
      {game.phase === 'roundEnd' ? <RoundEnd {...controls} /> : null}
      {game.phase === 'finished' ? (
        <h2 className="text-2xl font-bold">{text.remote.gameOver}</h2>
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
          <ol>
            {rankSeats(game.seats).map((seat) => (
              <SeatRow key={seat.id} {...controls} seat={seat}>
                <span className="font-semibold tabular-nums">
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
            className="h-12 text-base whitespace-normal"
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

      <footer className="sticky bottom-0 mt-auto space-y-2 border-t bg-background py-3">
        <p role="alert" className="text-center font-medium text-destructive">
          {problem ? errorText(language, problem) : null}
        </p>
        {problem === 'signedOut' ? (
          <SignInLink gameId={gameId} text={text} />
        ) : null}
        <Button
          variant="outline"
          disabled={busy || !view.canUndo}
          onClick={() => {
            autoReturn.stop();
            void undo(from);
          }}
          className="h-12 w-full text-base"
        >
          {text.remote.undo}
        </Button>
      </footer>
    </main>
  );
}

/** Signing in comes back to this remote. */
function SignInLink({ gameId, text }: { gameId: string; text: SvoyakText }) {
  const back = encodeURIComponent(`/host/svoyak/${gameId}/remote`);
  return (
    <Button asChild className="h-12 w-full text-base">
      <a href={`/login?redirect=${back}`}>{text.remote.signIn}</a>
    </Button>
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
    <li className="flex items-center justify-between gap-3 border-b py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate">{name}</p>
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
      className="h-12 w-full text-base whitespace-normal"
    />
  );
}

function RoundEnd(controls: Controls) {
  const { game, text, busy, run } = controls;
  return (
    <div className="space-y-3">
      <h2 className="text-2xl font-bold">{text.remote.roundOver}</h2>
      {game.roundNumber < game.roundCount ? (
        <Button
          disabled={busy}
          onClick={() => void run({ type: 'nextRound' })}
          className="h-16 w-full text-lg"
        >
          {text.remote.nextRound}
        </Button>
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
          className="min-w-0 flex-1 text-base data-[size=default]:h-12"
        >
          <SelectValue placeholder={text.remote.pickChooser} />
        </SelectTrigger>
        <SelectContent>
          {game.seats.map(({ id, name }) => (
            <SelectItem key={id} value={id} className="min-h-11 text-base">
              {name}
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
  const chooser = game.seats.find(({ id }) => id === picked)?.id ?? null;
  return (
    <Section title={text.remote.players}>
      {game.seats.length === 0 ? <p>{text.remote.noPlayers}</p> : null}
      <ul>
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
      <Button
        variant="secondary"
        disabled={busy || game.seats.length === 0}
        onClick={() => void run({ type: 'warmUp' })}
        className="h-12 w-full text-base"
      >
        {text.remote.warmUp}
      </Button>
      <ChooserSelect {...controls} value={chooser} onChange={setPicked} />
      <Button
        variant="secondary"
        disabled={busy || game.seats.length === 0}
        onClick={() => {
          const index = Math.floor(Math.random() * game.seats.length);
          setPicked(game.seats[index].id);
        }}
        className="h-12 w-full text-base"
      >
        {text.remote.randomChooser}
      </Button>
      <Button
        disabled={busy || chooser === null}
        onClick={() => {
          if (chooser) void run({ type: 'start', chooser });
        }}
        className="h-14 w-full text-lg"
      >
        {text.remote.start}
      </Button>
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
          <h3 className="font-medium break-words">{theme}</h3>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(3.5rem,1fr))] gap-2">
            {cells.map(({ price, used }, column) => (
              <Button
                key={column}
                disabled={busy || used}
                aria-label={
                  used
                    ? `${theme}, ${price}, ${text.remote.played}`
                    : `${theme}, ${price}`
                }
                variant={used ? 'outline' : 'default'}
                onClick={() =>
                  void run({ type: 'openCell', theme: row, cell: column })
                }
                className="h-14 px-1 text-lg tabular-nums"
              >
                {used ? '' : price}
              </Button>
            ))}
          </div>
        </div>
      ))}
      <Button
        variant="secondary"
        disabled={busy}
        onClick={openRandom}
        className="h-14 w-full text-lg"
      >
        {text.remote.randomCell}
      </Button>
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
  if (!question) return null;
  const nameOf = (seatId: string) =>
    game.seats.find(({ id }) => id === seatId)?.name;
  const winner = question.winner && nameOf(question.winner.seatId);
  const { warmUp } = question;
  const shown = warmUp
    ? text.warmUp
    : {
        title: `${question.theme} · ${question.price}`,
        question: view.questionText,
        answer: view.answer,
      };

  return (
    <div className="space-y-4">
      <Section title={shown.title}>
        <p className="text-lg break-words">{shown.question}</p>
        <div className="rounded-md bg-accent p-3">
          <p className="text-sm">{text.remote.rightAnswer}</p>
          <p className="text-2xl font-bold break-words">{shown.answer}</p>
        </div>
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
            {view.presses.map(({ seatId, reactionMs, late }) => (
              <li
                key={seatId}
                className={cn(
                  'py-0.5',
                  seatId === question.winner?.seatId && 'font-bold'
                )}
              >
                {nameOf(seatId)} — {text.seconds(reactionMs)}
                {late ? ` (${text.remote.late})` : null}
              </li>
            ))}
          </ol>
        </Section>
      ) : null}

      {winner ? (
        <>
          <p className="text-xl font-bold break-words">
            {text.remote.answers(winner)}
          </p>
          <JudgeButtons
            key={`${question.openingId} ${question.winner?.seatId}`}
            text={text}
            busy={busy}
            run={run}
          />
        </>
      ) : question.revealed ? (
        <>
          {children}
          <Button
            disabled={busy}
            onClick={() => void run({ type: 'backToBoard' })}
            className="h-16 w-full text-lg"
          >
            {warmUp ? text.remote.backToLobby : text.remote.backToBoard}
          </Button>
        </>
      ) : (
        <>
          {question.openingId ? (
            <p className="text-center text-lg font-semibold">
              {text.remote.buzzerOpen}
            </p>
          ) : (
            <Button
              disabled={busy}
              onClick={() => void run({ type: 'openBuzzer' })}
              className="h-20 w-full text-xl"
            >
              {text.remote.openBuzzer}
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void run({ type: 'nobodyKnows' })}
            className="h-14 w-full text-lg"
          >
            {text.remote.nobodyKnows}
          </Button>
        </>
      )}
    </div>
  );
}

/** They appear where "Nobody knows" was, maybe under a finger on its way. */
const JUDGE_DELAY_MS = 400;

function JudgeButtons({
  text,
  busy,
  run,
}: Pick<Controls, 'text' | 'busy' | 'run'>) {
  const [isReady, setIsReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsReady(true), JUDGE_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="grid grid-cols-2 gap-3">
      <Button
        variant="destructive"
        disabled={busy || !isReady}
        onClick={() => void run({ type: 'judge', correct: false })}
        className="h-20 text-xl"
      >
        {text.remote.wrong}
      </Button>
      <Button
        disabled={busy || !isReady}
        onClick={() => void run({ type: 'judge', correct: true })}
        className="h-20 bg-emerald-800 text-xl text-white hover:bg-emerald-900"
      >
        {text.remote.correct}
      </Button>
    </div>
  );
}
