'use client';

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import type { Language, PublicView } from '@application/dtos/svoyak.dto';
import { useSvoyakBuzzer } from '@hooks/use-svoyak-buzzer';
import { usePageTitle, useSvoyakLanguage } from '@hooks/use-svoyak-language';
import {
  svoyakPublicKey,
  svoyakSeatKey,
  useSvoyakPublic,
} from '@hooks/use-svoyak-public';
import { useWakeLock } from '@hooks/use-wake-lock';
import {
  isMissing,
  requestCode,
  seatHeader,
  seatPath,
  svoyakRequest,
  type Joined,
} from '@lib/svoyak-api';
import { loadSeat, type StoredSeat } from '@lib/svoyak-seat-store';
import { errorText, svoyakText } from '@lib/svoyak-text';
import { JoinForm } from './join-form';
import { LanguageSwitch } from './language-switch';
import { PhoneFace } from './phone-face';

const SEAT_RETRY_MS = 3000;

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
    queryKey: [...svoyakSeatKey(gameId), seat?.seatId],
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
    void client.invalidateQueries({ queryKey: svoyakSeatKey(gameId) });

  // A deleted game takes its seats with it
  const isGameMissing = isMissing(game.error);
  useEffect(() => {
    if (isGameMissing)
      void client.invalidateQueries({ queryKey: svoyakSeatKey(gameId) });
  }, [client, gameId, isGameMissing]);

  const handleJoined = async (joined: Joined) => {
    if (joined.gameId !== gameId) {
      router.push(`/svoyak/${joined.gameId}`);
      return;
    }
    // First the state that holds the new seat: without it the phone would say
    // for a moment that the host removed it
    await client.invalidateQueries({ queryKey: svoyakPublicKey(gameId) });
    client.removeQueries({ queryKey: svoyakSeatKey(gameId) });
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
      data-theme="pine"
      lang={language}
      className="flex min-h-dvh flex-col bg-background p-4 text-foreground"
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
    <PhoneFace
      me={me}
      message={message}
      tone={tone}
      isTest={view.phase === 'lobby'}
      problem={pressProblem || problem}
      language={language}
      setLanguage={setLanguage}
      onTouch={onTouch}
    />
  );
}
