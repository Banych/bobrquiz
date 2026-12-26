'use client';

import { useRef, useState } from 'react';
import type {
  Language,
  PublicView,
  TvView,
} from '@application/dtos/svoyak.dto';
import { BeaverMascot } from '@components/brand/beaver-mascot';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@hooks/use-svoyak-language';
import { useSvoyakTv } from '@hooks/use-svoyak-host';
import { useSvoyakShow } from '@hooks/use-svoyak-show';
import { useSvoyakTvClips, type TvClips } from '@hooks/use-svoyak-tv-clips';
import { useWakeLock } from '@hooks/use-wake-lock';
import { requestCode } from '@lib/svoyak-api';
import type { Show } from '@lib/svoyak-show';
import { startSound } from '@lib/svoyak-sound';
import {
  errorText,
  roundRules,
  svoyakText,
  type SvoyakText,
} from '@lib/svoyak-text';
import { TvBoard } from './tv-board';
import { TvLobby } from './tv-lobby';
import { TvQuestion } from './tv-question';
import { TvPodium, TvTable } from './tv-ranking';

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
    void startSound();
  };

  return (
    <main
      lang={language}
      data-theme="pine"
      className="relative flex h-dvh flex-col overflow-hidden bg-background text-foreground"
    >
      {!isStarted ? (
        <div className="m-auto flex flex-col items-center gap-[3vmin] p-[3vmin] text-center">
          <BeaverMascot className="size-[28vmin]" />
          <h1 className="text-[15vmin] leading-none font-black tracking-tight">
            {text.gameName}
          </h1>
          <Button
            onClick={start}
            className="mt-[2vmin] h-auto rounded-[2.2vmin] px-[5vmin] py-[2.5vmin] text-[5vmin] font-extrabold whitespace-normal shadow-[0_1.3vmin_0_var(--pine-edge)] hover:bg-primary active:translate-y-[1.3vmin] active:shadow-none motion-reduce:transition-none"
          >
            {text.tv.start}
          </Button>
          <p className="mt-[1vmin] text-[3vmin] text-muted-foreground">
            {text.tv.startDetail}
          </p>
        </div>
      ) : data ? (
        <TvStage gameId={gameId} view={data} text={text} />
      ) : (
        <p className="m-auto text-[5vmin]">{text.loading}</p>
      )}
      {error ? (
        <p
          role="status"
          className="absolute right-4 bottom-4 z-20 rounded-md bg-red-800 px-4 py-2 text-[2.5vmin] text-white"
        >
          {errorText(language, requestCode(error))}
        </p>
      ) : null}
    </main>
  );
}

function TvStage({
  gameId,
  view,
  text,
}: {
  gameId: string;
  view: TvView;
  text: SvoyakText;
}) {
  const root = useRef<HTMLDivElement>(null);
  const { clips, isPlaying } = useSvoyakTvClips(gameId, view);
  const show = useSvoyakShow(view, root, isPlaying);
  return (
    <div ref={root} className="absolute inset-0 overflow-hidden">
      <TvPhase view={view} show={show} clips={clips} text={text} />
      <div
        data-m="confetti"
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      />
    </div>
  );
}

/** Lies over a new board for a moment. Only its motion shows it. */
function RoundRules({ game, text }: { game: PublicView; text: SvoyakText }) {
  return (
    <div
      data-m="rules"
      aria-hidden
      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-[3vmin] bg-background p-[3vmin] text-center [clip-path:circle(0)]"
    >
      <p className="text-[15vmin] leading-none font-black tracking-tight">
        {text.tv.round(game.roundNumber, game.roundCount)}
      </p>
      {roundRules(game, text).map(({ name, rule }) => (
        <p key={name} className="text-[5.4vmin] leading-tight text-balance">
          <span className="font-black">{name}. </span>
          {rule}
        </p>
      ))}
    </div>
  );
}

export function TvPhase({
  view,
  show,
  clips,
  text,
}: {
  view: TvView;
  show: Show;
  clips: TvClips;
  text: SvoyakText;
}) {
  const game = view.public;
  switch (game.phase) {
    case 'lobby':
      return <TvLobby game={game} text={text} />;
    case 'board':
      return (
        <>
          <TvBoard game={game} text={text} />
          {show.moment?.kind === 'board' &&
          roundRules(game, text).length > 0 ? (
            <RoundRules game={game} text={text} />
          ) : null}
        </>
      );
    case 'question':
      return (
        <>
          {/* The key that the question grows out of */}
          {(show.moment?.kind === 'open' || show.moment?.kind === 'special') &&
          show.before?.phase === 'board' ? (
            <div aria-hidden>
              <TvBoard game={show.before} text={text} />
            </div>
          ) : null}
          <TvQuestion view={view} show={show} clips={clips} text={text} />
        </>
      );
    case 'roundEnd':
      return <TvTable game={game} text={text} />;
    case 'finished':
      return <TvPodium game={game} text={text} />;
  }
}
