'use client';

import Link from 'next/link';
import type { Language, PublicView } from '@application/dtos/svoyak.dto';
import { cn } from '@/lib/utils';
import { usePageTitle, useSvoyakLanguage } from '@hooks/use-svoyak-language';
import { svoyakText } from '@lib/svoyak-text';
import { KeyButton, LIGHT_CARD } from './key-button';
import { LanguageSwitch } from './language-switch';
import { NewGameButton } from './new-game-button';

type GamesScreenProps = {
  /** Newest first. */
  games: ({ id: string; title: string } & Pick<
    PublicView,
    'joinCode' | 'phase'
  >)[];
  /** Newest first. */
  packs: { id: string; title: string; problemCount: number }[];
  initialLanguage: Language;
};

const packPage = (id: string): string => `/host/svoyak/packs/${id}`;

/**
 * The host's packs of questions and games. A game opens on the TV's laptop and
 * on the host's phone.
 */
export function GamesScreen({
  games,
  packs,
  initialLanguage,
}: GamesScreenProps) {
  const { language, setLanguage } = useSvoyakLanguage(initialLanguage);
  const text = svoyakText[language];
  usePageTitle(text.games.title);

  return (
    <main
      data-theme="pine-light"
      lang={language}
      className="mx-auto min-h-dvh max-w-2xl space-y-6 px-4 py-6"
    >
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-3xl leading-tight font-black">
          {text.games.title}
        </h1>
        <LanguageSwitch
          value={language}
          onChange={setLanguage}
          label={text.deviceLanguage}
        />
      </header>
      <section className="space-y-3">
        <h2 className="text-xl font-extrabold">{text.packs.title}</h2>
        {packs.length === 0 ? <p>{text.packs.none}</p> : null}
        <ul className="space-y-2">
          {packs.map(({ id, title, problemCount }) => (
            <li key={id}>
              {/* Links that load the whole page, so that the browser's Back
                  button asks before it drops unsaved changes */}
              <a
                href={packPage(id)}
                className="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <span className="min-w-0 font-bold break-words">{title}</span>
                <span
                  className={cn(
                    'shrink-0 text-sm',
                    problemCount > 0 && 'font-semibold text-destructive'
                  )}
                >
                  {problemCount > 0
                    ? text.packs.problemCount(problemCount)
                    : text.packs.ready}
                </span>
              </a>
            </li>
          ))}
        </ul>
        <KeyButton asChild tone="plain" className="w-full">
          <a href={packPage('new')}>{text.packs.create}</a>
        </KeyButton>
      </section>
      <NewGameButton language={language} />
      {games.length === 0 ? <p>{text.games.none}</p> : null}
      <ul className="space-y-4">
        {games.map(({ id, title, joinCode, phase }) => (
          <li key={id} className={cn(LIGHT_CARD, 'space-y-3 p-4')}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-xl font-black tracking-widest">{joinCode}</h2>
              <p>{text.games.phases[phase]}</p>
            </div>
            <p className="break-words">{title}</p>
            <div className="grid grid-cols-2 gap-3">
              <KeyButton asChild className="h-16">
                <Link
                  href={`/host/svoyak/${id}/tv`}
                  aria-label={`${text.games.tv}, ${joinCode}`}
                >
                  {text.games.tv}
                </Link>
              </KeyButton>
              <KeyButton asChild className="h-16">
                <Link
                  href={`/host/svoyak/${id}/remote`}
                  aria-label={`${text.games.remote}, ${joinCode}`}
                >
                  {text.games.remote}
                </Link>
              </KeyButton>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
