'use client';

import { useId } from 'react';
import { MAX_LINK, MAX_SECONDS } from '@application/dtos/svoyak-pack.dto';
import type { AnswerLink } from '@application/dtos/svoyak.dto';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { linkTrouble, shownLink } from '@lib/svoyak-answer-link';
import type { SvoyakText } from '@lib/svoyak-text';
import { LIGHT_FIELD } from './key-button';
import { PackTvPreview } from './pack-tv-preview';

/** A link that the TV shows with the right answer, and which part of a video. */
export function PackLinkBox({
  link,
  isUnused,
  heading,
  answer,
  onChange,
  packs,
}: {
  link: AnswerLink | undefined;
  /** The answer has a clip. */
  isUnused: boolean;
  heading: string;
  answer: string;
  onChange: (link: AnswerLink | undefined) => void;
  packs: SvoyakText['packs'];
}) {
  const id = useId();
  const texts = packs.link;
  const trouble = link ? linkTrouble(link) : null;
  const kind = link && shownLink(link)?.kind;
  // Seconds from a pasted pack must be seen to be put right
  const hasTimes =
    kind === 'youtube' || link?.from !== undefined || link?.to !== undefined;
  const timeField = (field: 'from' | 'to', label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`${id}-${field}`}>{label}</Label>
      <Input
        id={`${id}-${field}`}
        value={link?.[field] ?? ''}
        inputMode="numeric"
        autoComplete="off"
        maxLength={String(MAX_SECONDS).length}
        onChange={({ target }) => {
          const digits = target.value.replace(/\D/g, '');
          const seconds = Math.min(Number(digits), MAX_SECONDS);
          if (link)
            onChange({ ...link, [field]: digits ? seconds : undefined });
        }}
        className={cn(
          LIGHT_FIELD,
          'h-11 w-32 text-base tabular-nums md:text-base'
        )}
      />
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-url`}>{texts.label}</Label>
        <Input
          id={`${id}-url`}
          type="url"
          value={link?.url ?? ''}
          maxLength={MAX_LINK}
          autoComplete="off"
          placeholder="https://"
          aria-invalid={trouble === 'notHttps'}
          aria-describedby={`${id}-about`}
          onChange={({ target }) => {
            const url = target.value.trim();
            onChange(url ? { ...link, url } : undefined);
          }}
          className={cn(LIGHT_FIELD, 'h-11 text-base md:text-base')}
        />
      </div>
      {hasTimes ? (
        <div className="flex flex-wrap gap-3">
          {timeField('from', texts.start)}
          {timeField('to', texts.end)}
        </div>
      ) : null}
      <p
        id={`${id}-about`}
        role="status"
        className={cn(
          'text-sm font-semibold empty:hidden',
          trouble && 'text-destructive'
        )}
      >
        {trouble
          ? texts[trouble]
          : kind && (isUnused ? texts.unused : texts.kinds[kind])}
      </p>
      {link && !trouble ? (
        <PackTvPreview
          label={texts.test}
          heading={heading}
          question={answer}
          link={link}
          packs={packs}
        />
      ) : null}
    </div>
  );
}
