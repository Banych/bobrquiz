'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Language } from '@application/dtos/svoyak.dto';
import { Button } from '@/components/ui/button';
import { postSvoyak, requestCode } from '@lib/svoyak-api';
import { errorText, svoyakText } from '@lib/svoyak-text';
import { LanguageSwitch } from './language-switch';

/** Makes a game with the built-in test board, after asking for the TV's language. */
export function NewTestGameButton({ language }: { language: Language }) {
  const router = useRouter();
  /** Null until the host picks one: this device's language is the likely one. */
  const [picked, setPicked] = useState<Language | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const text = svoyakText[language].games;
  const tvLanguage = picked ?? language;

  const create = async () => {
    setIsCreating(true);
    setErrorCode(null);
    try {
      await postSvoyak('/api/svoyak/games', { test: true, tvLanguage });
      router.refresh();
    } catch (error) {
      setErrorCode(requestCode(error));
    } finally {
      setIsCreating(false);
    }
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
        disabled={isCreating}
        onClick={() => void create()}
        className="h-14 w-full text-lg"
      >
        {isCreating ? text.creating : text.newTestGame}
      </Button>
      <p role="alert" className="text-center text-destructive empty:hidden">
        {errorCode ? errorText(language, errorCode) : null}
      </p>
    </div>
  );
}
