'use client';

import type { Language } from '@application/dtos/svoyak.dto';
import { cn } from '@/lib/utils';
import { svoyakText } from '@lib/svoyak-text';

const LANGUAGES: Language[] = ['en', 'ru'];

type LanguageSwitchProps = {
  value: Language;
  onChange: (language: Language) => void;
  /** Read aloud: what this switch changes. */
  label: string;
  disabled?: boolean;
  className?: string;
};

export function LanguageSwitch({
  value,
  onChange,
  label,
  disabled = false,
  className,
}: LanguageSwitchProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('inline-flex shrink-0 rounded-md border', className)}
    >
      {LANGUAGES.map((language) => (
        <button
          key={language}
          type="button"
          aria-pressed={value === language}
          disabled={disabled}
          onClick={() => onChange(language)}
          className={cn(
            'min-h-11 min-w-11 px-3 text-sm font-semibold outline-none first:rounded-l-md last:rounded-r-md focus-visible:ring-[3px] focus-visible:ring-ring disabled:opacity-50',
            value === language
              ? 'bg-primary text-primary-foreground'
              : 'text-foreground'
          )}
        >
          {svoyakText[value].languages[language]}
        </button>
      ))}
    </div>
  );
}
