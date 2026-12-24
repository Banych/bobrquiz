'use client';

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import type { Language, PublicView } from '@application/dtos/svoyak.dto';
import { useSvoyakBuzzer, type ButtonTone } from '@hooks/use-svoyak-buzzer';
import { usePageTitle, useSvoyakLanguage } from '@hooks/use-svoyak-language';
import { svoyakPublicKey, useSvoyakPublic } from '@hooks/use-svoyak-public';
import { useWakeLock } from '@hooks/use-wake-lock';
import { cn } from '@/lib/utils';
import {
  isMissing,
  requestCode,
  seatHeader,
  seatPath,
  svoyakRequest,
  type Joined,
} from '@lib/svoyak-api';
import { scoreText } from '@lib/svoyak-board';
import { loadSeat, type StoredSeat } from '@lib/svoyak-seat-store';
import { errorText, svoyakText } from '@lib/svoyak-text';
import { JoinForm } from './join-form';
import { LanguageSwitch } from './language-switch';

const SEAT_RETRY_MS = 3000;

const seatKey = (gameId: string) => ['svoyak', gameId, 'seat'] as const;

const TONES: Record<ButtonTone, string> = {
  go: 'bg-primary text-primary-foreground',
  blocked: 'bg-red-800 text-white',
  won: 'bg-emerald-800 text-white',
  wait: 'bg-muted text-foreground',
};

type PhoneScreenProps = { gameId: string; initialLanguage: Language };

/** A guest's phone: finds its seat, else asks to join. */
export function PhoneScreen({ gameId, initialLanguage }: PhoneScreenProps) {
  const router = useRouter();
  const client = useQueryClient();
  const { language, setLanguage } = useSvoyakLanguage(initialLanguage);
  /** Undefined until the phone's storage was read. */
  const [seat, setSeat] = useState<StoredSeat | null>();
  const game = useSvoyakPublic(gameId);
  const text = svoyakText[language];
  useWakeLock();

  useEffect(() => setSeat(loadSeat(gameId)), [gameId]);

  const seatCheck = useQuery({
    queryKey: [...seatKey(gameId), seat?.seatId],
    queryFn: async ({ signal }) =>
      seat
        ? svoyakRequest<{ seatId: string }>(seatPath(gameId, seat.seatId), {
            headers: seatHeader(seat),
            signal,
          })
        : null,
    enabled: Boolean(seat),
    staleTime: Infinity,
    refetchOnWindowFocus: 'always',
    // Only a 404 ends the seat; anything else is asked again
    refetchInterval: ({ state }) =>
      state.error && !isMissing(state.error) ? SEAT_RETRY_MS : false,
    retry: false,
    networkMode: 'always',
  });
  const checkSeat = () =>
    void client.invalidateQueries({ queryKey: seatKey(gameId) });

  // A deleted game takes its seats with it
  const isGameMissing = isMissing(game.error);
  useEffect(() => {
    if (isGameMissing)
      void client.invalidateQueries({ queryKey: seatKey(gameId) });
  }, [client, gameId, isGameMissing]);

  const handleJoined = async (joined: Joined) => {
    if (joined.gameId !== gameId) {
      router.push(`/svoyak/${joined.gameId}`);
      return;
    }
    // First the state that holds the new seat: without it the phone would say
    // for a moment that the host removed it
    await client.invalidateQueries({ queryKey: svoyakPublicKey(gameId) });
    client.removeQueries({ queryKey: seatKey(gameId) });
    setSeat({ seatId: joined.seatId, token: joined.token });
  };

  const problem = game.error
    ? errorText(language, requestCode(game.error))
    : null;
  const isSeatLost = Boolean(seat) && isMissing(seatCheck.error);

  if (seat === null || isSeatLost) {
    if (!game.data && !game.error)
      return (
        <Loading
          text={text.loading}
          language={language}
          setLanguage={setLanguage}
        />
      );
    return (
      <JoinForm
        initialCode={game.data?.joinCode ?? ''}
        language={language}
        setLanguage={setLanguage}
        notice={isSeatLost ? text.join.askHost : (problem ?? undefined)}
        onJoined={handleJoined}
      />
    );
  }
  if (!seat || !game.data)
    return (
      <Loading
        text={problem ?? text.loading}
        language={language}
        setLanguage={setLanguage}
      />
    );
  return (
    <Buzzer
      gameId={gameId}
      seat={seat}
      view={game.data}
      language={language}
      setLanguage={setLanguage}
      problem={problem}
      onSeatMissing={checkSeat}
    />
  );
}

function Loading({
  text,
  language,
  setLanguage,
}: {
  text: string;
  language: Language;
  setLanguage: (language: Language) => void;
}) {
  return (
    <main
      lang={language}
      className="dark flex min-h-dvh flex-col bg-background p-4 text-foreground"
    >
      <div className="flex justify-end">
        <LanguageSwitch
          value={language}
          onChange={setLanguage}
          label={svoyakText[language].deviceLanguage}
        />
      </div>
      <p role="status" className="m-auto p-2 text-center text-xl">
        {text}
      </p>
    </main>
  );
}

type BuzzerProps = {
  gameId: string;
  seat: StoredSeat;
  view: PublicView;
  language: Language;
  setLanguage: (language: Language) => void;
  /** The state could not be read; the last one stays on the screen. */
  problem: string | null;
  onSeatMissing: () => void;
};

function Buzzer({
  gameId,
  seat,
  view,
  language,
  setLanguage,
  problem,
  onSeatMissing,
}: BuzzerProps) {
  const text = svoyakText[language];
  const { message, tone, errorCode, onTouch } = useSvoyakBuzzer({
    gameId,
    seat,
    view,
    language,
    onSeatMissing,
  });
  usePageTitle(`${text.phone.title} — ${text.gameName}`);

  const me = view.seats.find(({ id }) => id === seat.seatId);
  const pressProblem =
    errorCode === 'rateLimited'
      ? errorText(language, errorCode)
      : errorCode && text.phone.notSent;

  return (
    <main
      lang={language}
      className="dark flex h-dvh flex-col gap-3 bg-background p-3 text-foreground select-none"
    >
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold">{me?.name}</h1>
          {me ? (
            <p className="text-muted-foreground">
              {text.phone.score}:{' '}
              <span className="font-semibold text-foreground tabular-nums">
                {scoreText(me.score)}
              </span>
            </p>
          ) : null}
        </div>
        <LanguageSwitch
          value={language}
          onChange={setLanguage}
          label={text.deviceLanguage}
        />
      </header>
      <button
        type="button"
        aria-disabled={!message.canTouch}
        // Faster than a click, which waits for the finger to leave
        onPointerDown={(event) => onTouch(event.nativeEvent.timeStamp)}
        // A keyboard or a screen reader clicks without a pointer
        onClick={(event) => {
          if (event.detail === 0) onTouch(event.nativeEvent.timeStamp);
        }}
        onContextMenu={(event) => event.preventDefault()}
        className={cn(
          'flex min-h-0 flex-1 touch-none flex-col items-center justify-center gap-4 rounded-3xl p-4 text-center outline-none [-webkit-touch-callout:none] focus-visible:ring-4 focus-visible:ring-foreground',
          tone === 'go' && 'active:brightness-90',
          TONES[tone]
        )}
      >
        <span aria-live="polite" className="contents">
          <span className="max-w-full text-[clamp(2.25rem,13vw,5rem)] leading-tight font-bold text-balance break-words">
            {message.title}
          </span>
          {message.detail ? (
            <span className="max-w-full text-xl text-balance break-words">
              {message.detail}
            </span>
          ) : null}
        </span>
      </button>
      <p role="status" className="min-h-6 text-center text-sm">
        {pressProblem || problem}
      </p>
    </main>
  );
}
