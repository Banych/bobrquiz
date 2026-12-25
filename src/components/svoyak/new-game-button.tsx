'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Language } from '@application/dtos/svoyak.dto';
import { Button } from '@/components/ui/button';
import { postSvoyak, requestCode } from '@lib/svoyak-api';
import { errorText, svoyakText } from '@lib/svoyak-text';
import { LanguageSwitch } from './language-switch';

type NewGameButtonProps = {
  language: Language;
  /** Without one: the built-in test board. */
  packId?: string;
  /** Why no game can be made now. */
  blocked?: string | null;
};

/** Makes a game, after asking for the TV's language. */
export function NewGameButton({
  language,
  packId,
  blocked = null,
}: NewGameButtonProps) {
  const router = useRouter();
  /** Null until the host picks one: this device's language is the likely one. */
  const [picked, setPicked] = useState<Language | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const { games: text, packs } = svoyakText[language];
  const tvLanguage = picked ?? language;

  const create = async () => {
    setIsCreating(true);
    setErrorCode(null);
    try {
      await postSvoyak('/api/svoyak/games', {
        ...(packId ? { packId } : { test: true }),
        tvLanguage,
      });
      if (packId) {
        // Stays disabled: the list is on its way, and a second tap would make
        // a second game
        router.push('/host/svoyak');
        router.refresh();
        return;
      }
      router.refresh();
    } catch (error) {
      setErrorCode(requestCode(error));
    }
    setIsCreating(false);
  };

  return (
    <div className="space-y-3 rounded-xl border p-4">
      <div className="flex items-center justify-between gap-3">
        <span>{text.tvLanguage}</span>
        <LanguageSwitch
          value={tvLanguage}
          onChange={setPicked}
          label={text.tvLanguage}
          disabled={isCreating}
        />
      </div>
      <Button
        variant={packId ? 'default' : 'secondary'}
        disabled={isCreating || blocked !== null}
        onClick={() => void create()}
        className="h-14 w-full text-lg"
      >
        {isCreating ? text.creating : packId ? packs.newGame : text.newTestGame}
      </Button>
      {blocked ? <p className="text-center">{blocked}</p> : null}
      <p role="alert" className="text-center text-destructive empty:hidden">
        {errorCode ? errorText(language, errorCode) : null}
      </p>
    </div>
  );
}
