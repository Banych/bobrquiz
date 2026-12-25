'use client';

import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type {
  Language,
  PublicView,
  TvView,
} from '@application/dtos/svoyak.dto';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@hooks/use-svoyak-language';
import { useSvoyakTv } from '@hooks/use-svoyak-host';
import { useWakeLock } from '@hooks/use-wake-lock';
import { cn } from '@/lib/utils';
import { requestCode } from '@lib/svoyak-api';
import { rankSeats, scoreText } from '@lib/svoyak-board';
import { playTestSound } from '@lib/svoyak-sound';
import { errorText, svoyakText, type SvoyakText } from '@lib/svoyak-text';

type TvScreenProps = { gameId: string; initialLanguage: Language };

/** The screen everybody looks at. It has no controls after the start. */
export function TvScreen({ gameId, initialLanguage }: TvScreenProps) {
  const [isStarted, setIsStarted] = useState(false);
  const { data, error } = useSvoyakTv(gameId);
  const language = data?.public.tvLanguage ?? initialLanguage;
  const text = svoyakText[language];
  useWakeLock();
  usePageTitle(`${text.tv.title} — ${text.gameName}`);

  const start = () => {
    setIsStarted(true);
    void playTestSound();
  };

  return (
    <main
      lang={language}
      className="dark relative flex h-dvh flex-col overflow-hidden bg-background p-[2.5vmin] text-foreground"
    >
      {!isStarted ? (
        <div className="m-auto flex flex-col items-center gap-[3vmin] text-center">
          <h1 className="text-[8vmin] leading-tight font-bold">
            {text.gameName}
          </h1>
          <Button
            onClick={start}
            className="h-auto px-[5vmin] py-[3vmin] text-[5vmin] whitespace-normal"
          >
            {text.tv.start}
          </Button>
          <p className="text-[3vmin] text-muted-foreground">
            {text.tv.startDetail}
          </p>
        </div>
      ) : data ? (
        <Phase view={data} text={text} />
      ) : (
        <p className="m-auto text-[5vmin]">{text.loading}</p>
      )}
      {error ? (
        <p
          role="status"
          className="absolute right-4 bottom-4 rounded-md bg-red-800 px-4 py-2 text-[2.5vmin] text-white"
        >
          {errorText(language, requestCode(error))}
        </p>
      ) : null}
    </main>
  );
}

function Phase({ view, text }: { view: TvView; text: SvoyakText }) {
  const game = view.public;
  switch (game.phase) {
    case 'lobby':
      return <Lobby game={game} text={text} />;
    case 'board':
      return <Board game={game} text={text} />;
    case 'question':
      return <Question view={view} text={text} />;
    case 'roundEnd':
      return <Ranking game={game} title={text.tv.roundOver} />;
    case 'finished':
      return <Ranking game={game} title={text.tv.finalTable} />;
  }
}

type GameProps = { game: PublicView; text: SvoyakText };

/** Shown only after a click, so `window` is there. */
const joinPageUrl = (): string => `${window.location.origin}/svoyak`;

function JoinQr({ game, text, className }: GameProps & { className: string }) {
  return (
    <QRCodeSVG
      value={`${joinPageUrl()}?code=${encodeURIComponent(game.joinCode)}`}
      title={text.tv.qr}
      marginSize={2}
      className={className}
    />
  );
}

function Lobby({ game, text }: GameProps) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[auto_1fr] items-center gap-[6vmin]">
      <div className="flex flex-col items-center gap-[2.5vmin] text-center">
        <div className="rounded-2xl bg-white p-[2vmin]">
          <JoinQr game={game} text={text} className="size-[42vmin]" />
        </div>
        <p className="text-[3vmin]">
          {text.tv.scan}
          <br />
          <span className="font-semibold">
            {joinPageUrl().replace(/^https?:\/\//, '')}
          </span>
        </p>
      </div>
      <div className="flex min-h-0 min-w-0 flex-col gap-[4vmin] self-stretch">
        <div>
          <p className="text-[3.5vmin] text-muted-foreground">{text.tv.code}</p>
          <h1 className="font-mono text-[18vmin] leading-none font-black tracking-widest">
            {game.joinCode}
          </h1>
        </div>
        {game.seats.length === 0 ? (
          <p className="text-[4vmin]">{text.tv.nobodyYet}</p>
        ) : (
          <ul className="flex min-h-0 flex-wrap content-start gap-[1.5vmin] overflow-hidden">
            {game.seats.map(({ id, name, tested }) => (
              <li
                key={id}
                className={cn(
                  'max-w-full truncate rounded-full border-2 border-muted-foreground font-semibold',
                  game.seats.length > 14
                    ? 'px-[2vmin] py-[0.6vmin] text-[2.4vmin]'
                    : 'px-[2.5vmin] py-[1vmin] text-[3.5vmin]',
                  tested && 'border-primary bg-primary text-primary-foreground'
                )}
              >
                {name}
                {tested ? (
                  <span className="sr-only"> — {text.tv.tested}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Board({ game, text }: GameProps) {
  const chooser = game.seats.find(({ id }) => id === game.chooser);
  const columns = Math.max(1, ...game.board.map(({ cells }) => cells.length));
  // The usual 6 × 5 board gets the large sizes; the biggest is 8 × 8
  const isTall = game.board.length > 6;
  const isWide = columns > 6;
  return (
    <>
      <header className="mb-[2vmin] flex items-baseline justify-between gap-[4vmin] text-[3.5vmin]">
        <h1 className="font-semibold">
          {text.tv.round(game.roundNumber, game.roundCount)}
        </h1>
        {chooser ? (
          <p className="min-w-0 truncate font-semibold text-primary">
            {text.tv.chooses(chooser.name)}
          </p>
        ) : null}
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_26vw] gap-[3vmin]">
        <table className="h-full w-full table-fixed border-separate border-spacing-[0.8vmin]">
          <tbody>
            {game.board.map(({ theme, cells }, row) => (
              <tr key={row}>
                <th
                  scope="row"
                  className={cn(
                    'w-[30%] rounded-md bg-muted px-[2vmin] text-left leading-tight font-semibold break-words',
                    isTall ? 'text-[2.6vmin]' : 'text-[3.4vmin]'
                  )}
                >
                  {theme}
                </th>
                {Array.from({ length: columns }, (_, column) => {
                  const cell = cells[column];
                  return (
                    <td
                      key={column}
                      className={cn(
                        'rounded-md text-center font-bold tabular-nums',
                        isWide ? 'text-[3.4vmin]' : 'text-[5vmin]',
                        cell && !cell.used
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted/40'
                      )}
                    >
                      {cell && !cell.used ? cell.price : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex min-h-0 flex-col justify-between gap-[2vmin]">
          <section aria-label={text.scores} className="min-h-0 overflow-hidden">
            <RankedList game={game} />
          </section>
          {/* For a late guest, or a phone that lost its page */}
          {game.seats.length > MAX_SEATS_BESIDE_QR ? null : (
            <div className="flex shrink-0 items-center gap-[2vmin]">
              <JoinQr
                game={game}
                text={text}
                className="size-[15vmin] rounded-md"
              />
              <p className="min-w-0 text-[2.2vmin] text-muted-foreground">
                {text.tv.code}
                <br />
                <span className="font-mono text-[5vmin] leading-tight font-bold tracking-widest text-foreground">
                  {game.joinCode}
                </span>
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/** A longer list needs the whole height. */
const MAX_SEATS_BESIDE_QR = 14;

function RankedList({ game }: { game: PublicView }) {
  const isLong = game.seats.length > MAX_SEATS_BESIDE_QR;
  return (
    <ol className={isLong ? 'space-y-[0.3vmin]' : 'space-y-[0.6vmin]'}>
      {rankSeats(game.seats).map(({ id, name, score, place }) => (
        <li
          key={id}
          className={cn(
            'flex items-baseline gap-[1.5vmin] rounded-md px-[1.5vmin]',
            isLong
              ? 'text-[2vmin] leading-tight'
              : game.seats.length > 10
                ? 'py-[0.4vmin] text-[2.8vmin] leading-tight'
                : 'py-[0.4vmin] text-[3.2vmin]',
            id === game.chooser && 'bg-accent'
          )}
        >
          <span className="w-[4vmin] text-right text-muted-foreground tabular-nums">
            {place}
          </span>
          <span className="min-w-0 flex-1 truncate">{name}</span>
          <span className="font-bold tabular-nums">{scoreText(score)}</span>
        </li>
      ))}
    </ol>
  );
}

function Question({ view, text }: { view: TvView; text: SvoyakText }) {
  const { public: game } = view;
  const { question } = game;
  if (!question) return null;
  const { question: questionText, answer } = question.warmUp
    ? text.warmUp
    : { question: view.questionText, answer: view.answer };
  const winner = game.seats.find(({ id }) => id === question.winner?.seatId);
  return (
    <>
      <p className="text-center text-[3.5vmin] text-muted-foreground">
        {question.warmUp
          ? text.warmUp.title
          : `${question.theme} · ${question.price}`}
      </p>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[4vmin] overflow-hidden px-[4vmin] text-center text-balance break-words">
        {question.revealed && answer !== null ? (
          <>
            <p className="text-[3.5vmin] text-muted-foreground">
              {questionText}
            </p>
            <p className="text-[4vmin]">{text.tv.rightAnswer}</p>
            <h1 className="max-w-full text-[10vmin] leading-tight font-bold text-primary">
              {answer}
            </h1>
          </>
        ) : (
          <h1
            className={cn(
              'max-w-full leading-tight font-semibold',
              (questionText?.length ?? 0) > 200
                ? 'text-[4.5vmin]'
                : 'text-[7vmin]'
            )}
          >
            {questionText}
          </h1>
        )}
      </div>
      <div
        role="status"
        className="my-[2vmin] flex h-[13vmin] items-center justify-center"
      >
        {winner ? (
          <p
            data-testid="svoyak-winner"
            className="w-full truncate rounded-xl bg-primary px-[3vmin] py-[1.5vmin] text-center text-[7vmin] leading-tight font-bold text-primary-foreground"
          >
            {text.tv.answers(winner.name)}
          </p>
        ) : question.openingId ? (
          <p className="text-[7vmin] leading-tight font-bold text-primary">
            {text.tv.pressNow}
          </p>
        ) : null}
      </div>
      <ul
        aria-label={text.scores}
        className="flex flex-wrap justify-center gap-[1vmin]"
      >
        {game.seats.map(({ id, name, score }) => (
          <li
            key={id}
            className={cn(
              'flex max-w-[24vw] gap-[1.2vmin] rounded-md bg-muted px-[1.6vmin] py-[0.6vmin]',
              game.seats.length > 14 ? 'text-[2vmin]' : 'text-[2.8vmin]',
              id === winner?.id && 'bg-primary text-primary-foreground'
            )}
          >
            <span className="truncate">{name}</span>
            <span className="font-bold tabular-nums">{scoreText(score)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Ranking({ game, title }: { game: PublicView; title: string }) {
  const seats = rankSeats(game.seats);
  const isLong = seats.length > 10;
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-[4vmin]">
      <h1 className="text-[8vmin] leading-tight font-bold">{title}</h1>
      <ol
        className={cn(
          'w-full gap-x-[6vmin]',
          isLong
            ? 'columns-2 text-[2.8vmin] leading-tight'
            : 'max-w-[110vmin] text-[5vmin]'
        )}
      >
        {seats.map(({ id, name, score, place }) => (
          <li
            key={id}
            className={cn(
              'flex break-inside-avoid items-baseline gap-[3vmin] border-b py-[0.6vmin]',
              place === 1 && 'font-bold text-primary'
            )}
          >
            <span className="w-[7vmin] text-right tabular-nums">{place}</span>
            <span className="min-w-0 flex-1 truncate">{name}</span>
            <span className="font-bold tabular-nums">{scoreText(score)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
