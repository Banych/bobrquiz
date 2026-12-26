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
import { cn } from '@/lib/utils';
import type { ClipField, PackClipsApi } from '@hooks/use-pack-clips';
import type { Cell, CellPosition } from '@lib/svoyak-pack-edit';
import { problemText, svoyakText } from '@lib/svoyak-text';
import { ConfirmButton } from './confirm-button';
import { LIGHT_CARD, LIGHT_FIELD } from './key-button';
import { PackClipBox } from './pack-clip-box';
import { PackLinkBox } from './pack-link-box';
import { PackTvPreview } from './pack-tv-preview';
import { PackTypeBox } from './pack-type-box';

type PackCellFormProps = {
  cell: Cell;
  position: CellPosition;
  packClips: PackClipsApi;
  /** False until the pack is saved for the first time. */
  isStored: boolean;
  themeName: string;
  /** Those of this cell. */
  problems: PackProblem[];
  onChange: (change: Partial<Cell>) => void;
  onRemove: () => void;
  language: Language;
};

/** One cell of the board: what is asked, what is right, and for how much. */
export function PackCellForm({
  cell,
  position,
  packClips,
  isStored,
  themeName,
  problems,
  onChange,
  onRemove,
  language,
}: PackCellFormProps) {
  const text = svoyakText[language];
  const { packs, cancel } = text;
  const id = useId();
  const { price, question, answer, note = '', checked = false } = cell;
  const heading = `${themeName} · ${price || '?'}`;
  const clipBox = (field: ClipField) => (
    <PackClipBox
      target={{ position, field }}
      clipRef={cell[field]}
      packClips={packClips}
      isStored={isStored}
      onChange={(ref) => onChange({ [field]: ref })}
      language={language}
    />
  );
  const preview = (field: ClipField, label: string, shown: string) => (
    <PackTvPreview
      label={label}
      heading={heading}
      question={shown}
      clip={packClips.clips.find(({ id }) => id === cell[field]?.id)}
      clipRef={cell[field]}
      link={
        field === 'answerClip' && !cell.answerClip ? cell.answerLink : undefined
      }
      packs={packs}
    />
  );
  return (
    <section aria-label={heading} className={cn(LIGHT_CARD, 'space-y-4 p-4')}>
      <h3 className="text-2xl leading-tight font-black break-words">
        {heading}
      </h3>
      <ul
        role="status"
        className="space-y-1 font-semibold text-destructive empty:hidden"
      >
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
          className={cn(
            LIGHT_FIELD,
            'h-11 w-32 text-base tabular-nums md:text-base'
          )}
        />
      </div>
      <PackTypeBox cell={cell} onChange={onChange} text={text} />
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-question`}>{packs.question}</Label>
        <Textarea
          id={`${id}-question`}
          value={question}
          maxLength={MAX_QUESTION}
          onChange={({ target }) => onChange({ question: target.value })}
          className={cn(LIGHT_FIELD, 'min-h-28 text-base md:text-base')}
        />
        {question.length > LONG_QUESTION ? (
          <p className="text-sm font-semibold">
            {packs.longQuestion(question.length)}
          </p>
        ) : null}
      </div>
      {clipBox('clip')}
      {preview('clip', packs.showOnTv, question)}
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-answer`}>{packs.answer}</Label>
        <Textarea
          id={`${id}-answer`}
          value={answer}
          maxLength={MAX_ANSWER}
          onChange={({ target }) => onChange({ answer: target.value })}
          className={cn(LIGHT_FIELD, 'min-h-11 text-base md:text-base')}
        />
      </div>
      {clipBox('answerClip')}
      <PackLinkBox
        link={cell.answerLink}
        isUnused={cell.answerClip !== undefined}
        heading={heading}
        answer={answer}
        onChange={(answerLink) => onChange({ answerLink })}
        packs={packs}
      />
      {preview('answerClip', packs.clips.answerOnTv, answer)}
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-note`}>{packs.note}</Label>
        <Textarea
          id={`${id}-note`}
          value={note}
          maxLength={MAX_NOTE}
          onChange={({ target }) =>
            onChange({ note: target.value || undefined })
          }
          className={cn(LIGHT_FIELD, 'min-h-11 text-base md:text-base')}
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
        variant="link"
        label={packs.removeCell}
        detail={packs.removeCellDetail}
        confirm={packs.confirmRemove}
        cancel={cancel}
        onConfirm={onRemove}
        className="h-11 px-0 text-base font-bold text-destructive underline"
      />
    </section>
  );
}
