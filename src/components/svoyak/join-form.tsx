'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PLAYER_NAME_MAX_LENGTH } from '@application/dtos/player-input-limits';
import type { Language } from '@application/dtos/svoyak.dto';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { usePageTitle, useSvoyakLanguage } from '@hooks/use-svoyak-language';
import {
  cleanCode,
  cleanLine,
  joinGame,
  requestCode,
  type Joined,
} from '@lib/svoyak-api';
import { quizJoinPath } from '@lib/svoyak-code';
import { findSeatGame, saveSeat } from '@lib/svoyak-seat-store';
import { errorText, svoyakText } from '@lib/svoyak-text';
import { LanguageSwitch } from './language-switch';

/** A thick key, as on the TV's board. */
const KEY =
  'h-14 w-full rounded-2xl text-lg font-extrabold shadow-[0_5px_0_var(--pine-edge)] hover:bg-primary active:translate-y-1 active:shadow-[0_1px_0_var(--pine-edge)] motion-reduce:transition-none';
const FIELD =
  'h-14 rounded-2xl border-0 bg-white font-bold text-pine-ink selection:bg-pine-ink selection:text-white focus-visible:ring-4';

type JoinFormProps = {
  initialCode: string;
  /** Typed already, on the quiz's join page. */
  initialName?: string;
  language: Language;
  setLanguage: (language: Language) => void;
  /** Why the form shows again, when it does. */
  notice?: string;
  onJoined: (joined: Joined) => void | Promise<void>;
  /** Offers a phone that has a seat in this game its button back. */
  onReturn?: (gameId: string) => void;
};

export function JoinForm({
  initialCode,
  initialName = '',
  language,
  setLanguage,
  notice,
  onJoined,
  onReturn,
}: JoinFormProps) {
  const id = useId();
  // Until something is typed, a code that arrives late still shows
  const [typedCode, setCode] = useState<string | null>(null);
  const code = typedCode ?? initialCode;
  const [name, setName] = useState(initialName);
  const [isJoining, setIsJoining] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  /** Read after mount: the server has no phone storage. */
  const [ownGame, setOwnGame] = useState<string | null>(null);
  useEffect(() => setOwnGame(findSeatGame(cleanCode(code))), [code]);
  const text = svoyakText[language];
  usePageTitle(`${text.join.title} — ${text.gameName}`);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isJoining) return;
    if (!cleanLine(code) || !cleanLine(name)) {
      setErrorCode('badInput');
      return;
    }
    setIsJoining(true);
    setErrorCode(null);
    try {
      const joined = await joinGame(code, name);
      saveSeat(
        joined.gameId,
        { seatId: joined.seatId, token: joined.token },
        cleanCode(code)
      );
      await onJoined(joined);
      // Stays disabled: the next page is on its way, and a second join would
      // take the name
    } catch (error) {
      setErrorCode(requestCode(error));
      setIsJoining(false);
    }
  };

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
          label={text.deviceLanguage}
        />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6">
        <header className="text-center">
          <p className="text-muted-foreground">{text.gameName}</p>
          <h1 className="text-3xl font-black tracking-tight">
            {text.join.title}
          </h1>
        </header>
        {notice ? (
          <p
            role="status"
            className="rounded-2xl bg-card p-4 text-center font-semibold"
          >
            {notice}
          </p>
        ) : null}
        {onReturn && ownGame && !isJoining ? (
          <section className="space-y-3 rounded-2xl bg-card p-4 text-center">
            <p>{text.join.already}</p>
            <Button onClick={() => onReturn(ownGame)} className={KEY}>
              {text.join.back}
            </Button>
            <p className="pt-1 text-muted-foreground">
              {text.join.someoneElse}
            </p>
          </section>
        ) : null}
        {/* The browser's own messages would be in the browser's language */}
        <form noValidate onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor={`${id}-code`}>{text.join.code}</Label>
            <Input
              id={`${id}-code`}
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              maxLength={20}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className={cn(
                FIELD,
                'text-center text-2xl tracking-[0.3em] md:text-2xl'
              )}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-name`}>{text.join.name}</Label>
            <Input
              id={`${id}-name`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={PLAYER_NAME_MAX_LENGTH}
              autoComplete="nickname"
              className={cn(FIELD, 'text-lg md:text-lg')}
            />
          </div>
          <Button type="submit" disabled={isJoining} className={KEY}>
            {isJoining ? text.join.joining : text.join.button}
          </Button>
          <p role="alert" className="min-h-6 text-center font-semibold">
            {errorCode === 'notFound'
              ? text.join.unknownCode
              : errorCode && errorText(language, errorCode)}
          </p>
          {errorCode === 'notFound' ? (
            <Button
              asChild
              variant="outline"
              className="h-12 w-full rounded-2xl text-base font-bold"
            >
              <Link href={quizJoinPath(code)}>{text.join.toQuiz}</Link>
            </Button>
          ) : null}
        </form>
      </div>
    </main>
  );
}

/** The page behind the QR code. */
export function JoinScreen({
  initialCode,
  initialName,
  initialLanguage,
}: {
  initialCode: string;
  initialName: string;
  initialLanguage: Language;
}) {
  const router = useRouter();
  const { language, setLanguage } = useSvoyakLanguage(initialLanguage);
  return (
    <JoinForm
      initialCode={initialCode}
      initialName={initialName}
      language={language}
      setLanguage={setLanguage}
      onJoined={({ gameId }) => router.push(`/svoyak/${gameId}`)}
      onReturn={(gameId) => router.push(`/svoyak/${gameId}`)}
    />
  );
}
