'use client';

import Link from 'next/link';
import type { Language, PublicView } from '@application/dtos/svoyak.dto';
import { Button } from '@/components/ui/button';
import { usePageTitle, useSvoyakLanguage } from '@hooks/use-svoyak-language';
import { svoyakText } from '@lib/svoyak-text';
import { LanguageSwitch } from './language-switch';
import { NewTestGameButton } from './new-test-game-button';

type GamesScreenProps = {
  /** Newest first. */
  games: ({ id: string } & Pick<PublicView, 'joinCode' | 'phase'>)[];
  initialLanguage: Language;
};

/** The host's games. Each opens on the TV's laptop and on the host's phone. */
export function GamesScreen({ games, initialLanguage }: GamesScreenProps) {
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
      <NewTestGameButton language={language} />
      {games.length === 0 ? <p>{text.games.none}</p> : null}
      <ul className="space-y-4">
        {games.map(({ id, joinCode, phase }) => (
          <li key={id} className="space-y-3 rounded-xl border p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-mono text-xl font-bold tracking-widest">
                {joinCode}
              </h2>
              <p>{text.games.phases[phase]}</p>
            </div>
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
