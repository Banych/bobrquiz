'use client';

import { useMemo } from 'react';
import type { Language } from '@application/dtos/svoyak.dto';
import {
  packWarnings,
  type PackContent,
} from '@application/dtos/svoyak-pack.dto';
import { placeText, svoyakText } from '@lib/svoyak-text';

/** What may spoil a game, but does not stop it. */
export function PackWarnings({
  content,
  language,
}: {
  content: PackContent;
  language: Language;
}) {
  const warnings = useMemo(() => packWarnings(content), [content]);
  if (warnings.length === 0) return null;
  const { packs, special: specials } = svoyakText[language];
  return (
    <ul className="max-h-60 list-inside list-disc space-y-1 overflow-y-auto">
      {warnings.map(({ place, code, special }, index) => (
        <li key={index} className="break-words">
          <span className="font-semibold">{placeText(language, place)}</span>:{' '}
          {packs.warnings[code](specials[special].name)}
        </li>
      ))}
    </ul>
  );
}
