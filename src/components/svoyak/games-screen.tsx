'use client';

import Link from 'next/link';
import type { Language, PublicView } from '@application/dtos/svoyak.dto';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { usePageTitle, useSvoyakLanguage } from '@hooks/use-svoyak-language';
import { svoyakText } from '@lib/svoyak-text';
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
      lang={language}
      className="mx-auto min-h-dvh max-w-2xl space-y-6 px-4 py-6"
    >
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{text.games.title}</h1>
        <LanguageSwitch
          value={language}
          onChange={setLanguage}
          label={text.deviceLanguage}
        />
      </header>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{text.packs.title}</h2>
        {packs.length === 0 ? <p>{text.packs.none}</p> : null}
        <ul className="space-y-2">
          {packs.map(({ id, title, problemCount }) => (
            <li key={id}>
              {/* Links that load the whole page, so that the browser's Back
                  button asks before it drops unsaved changes */}
              <a
                href={packPage(id)}
                className="flex min-h-14 items-center justify-between gap-3 rounded-xl border px-4 py-3 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <span className="min-w-0 font-semibold break-words">
                  {title}
                </span>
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
        <Button asChild className="h-14 w-full text-lg">
          <a href={packPage('new')}>{text.packs.create}</a>
        </Button>
      </section>
      <NewGameButton language={language} />
      {games.length === 0 ? <p>{text.games.none}</p> : null}
      <ul className="space-y-4">
        {games.map(({ id, title, joinCode, phase }) => (
          <li key={id} className="space-y-3 rounded-xl border p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-mono text-xl font-bold tracking-widest">
                {joinCode}
              </h2>
              <p>{text.games.phases[phase]}</p>
            </div>
            <p className="break-words">{title}</p>
            <div className="grid grid-cols-2 gap-3">
              <Button asChild className="h-16 text-lg">
                <Link
                  href={`/host/svoyak/${id}/tv`}
                  aria-label={`${text.games.tv}, ${joinCode}`}
                >
                  {text.games.tv}
                </Link>
              </Button>
              <Button asChild variant="secondary" className="h-16 text-lg">
                <Link
                  href={`/host/svoyak/${id}/remote`}
                  aria-label={`${text.games.remote}, ${joinCode}`}
                >
                  {text.games.remote}
                </Link>
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
