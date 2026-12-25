'use client';

import { useId } from 'react';
import {
  LONG_QUESTION,
  MAX_ANSWER,
  MAX_NOTE,
  MAX_PRICE,
  MAX_QUESTION,
  type PackProblem,
} from '@application/dtos/svoyak-pack.dto';
import type { Language } from '@application/dtos/svoyak.dto';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { Cell } from '@lib/svoyak-pack-edit';
import { problemText, svoyakText } from '@lib/svoyak-text';
import { ConfirmButton } from './confirm-button';
import { PackTvPreview } from './pack-tv-preview';

type PackCellFormProps = {
  cell: Cell;
  themeName: string;
  /** Those of this cell. */
  problems: PackProblem[];
  onChange: (change: Partial<Cell>) => void;
  onRemove: () => void;
  language: Language;
};

/** One cell of the board: what is asked, what is right, and for how much. */
export function PackCellForm({
  cell: { price, question, answer, note = '', checked = false },
  themeName,
  problems,
  onChange,
  onRemove,
  language,
}: PackCellFormProps) {
  const { packs, cancel } = svoyakText[language];
  const id = useId();
  const heading = `${themeName} · ${price || '?'}`;
  return (
    <section
      aria-label={heading}
      className="space-y-4 rounded-xl border bg-card p-4"
    >
      <h3 className="text-lg font-bold break-words">{heading}</h3>
      <ul role="status" className="space-y-1 text-destructive empty:hidden">
        {problems.map((problem, index) => (
          <li key={index}>{problemText(language, problem)}</li>
        ))}
      </ul>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-price`}>{packs.price}</Label>
        <Input
          id={`${id}-price`}
          value={price || ''}
          inputMode="numeric"
          autoComplete="off"
          onChange={({ target }) =>
            onChange({ price: Number(target.value.replace(/\D/g, '')) })
          }
          maxLength={String(MAX_PRICE).length}
          className="h-11 w-32 tabular-nums"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-question`}>{packs.question}</Label>
        <Textarea
          id={`${id}-question`}
          value={question}
          maxLength={MAX_QUESTION}
          onChange={({ target }) => onChange({ question: target.value })}
          className="min-h-28 text-base"
        />
        {question.length > LONG_QUESTION ? (
          <p className="text-sm font-semibold">
            {packs.longQuestion(question.length)}
          </p>
        ) : null}
        <PackTvPreview heading={heading} question={question} packs={packs} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-answer`}>{packs.answer}</Label>
        <Textarea
          id={`${id}-answer`}
          value={answer}
          maxLength={MAX_ANSWER}
          onChange={({ target }) => onChange({ answer: target.value })}
          className="min-h-11 text-base"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-note`}>{packs.note}</Label>
        <Textarea
          id={`${id}-note`}
          value={note}
          maxLength={MAX_NOTE}
          onChange={({ target }) =>
            onChange({ note: target.value || undefined })
          }
          className="min-h-11 text-base"
        />
      </div>
      <div className="flex min-h-11 items-center gap-3">
        <Checkbox
          id={`${id}-checked`}
          checked={checked}
          disabled={!question.trim()}
          onCheckedChange={(value) => onChange({ checked: value === true })}
          className="size-6"
        />
        <Label htmlFor={`${id}-checked`} className="text-base">
          {packs.checked}
        </Label>
      </div>
      <ConfirmButton
        label={packs.removeCell}
        detail={packs.removeCellDetail}
        confirm={packs.confirmRemove}
        cancel={cancel}
        onConfirm={onRemove}
        className="h-11 w-full text-destructive"
      />
    </section>
  );
}
