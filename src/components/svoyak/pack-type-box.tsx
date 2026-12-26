'use client';

import { useId, useState } from 'react';
import {
  MAX_POINTS,
  PLAYABLE_TYPES,
  specialOf,
} from '@application/dtos/svoyak-pack.dto';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { flipSign, readScore } from '@lib/svoyak-board';
import type { Cell } from '@lib/svoyak-pack-edit';
import type { SvoyakText } from '@lib/svoyak-text';
import { KeyButton, LIGHT_FIELD, SMALL_KEY } from './key-button';

type TypeBoxProps = {
  cell: Cell;
  onChange: (change: Partial<Cell>) => void;
  text: SvoyakText;
};

/** What kind of cell it is, and what a gift brings. */
export function PackTypeBox({ cell, onChange, text }: TypeBoxProps) {
  const id = useId();
  const { type } = cell;
  const kinds: Cell['type'][] = ['normal', ...PLAYABLE_TYPES];
  // From a pasted pack: it must be seen to be changed
  if (!kinds.includes(type)) kinds.push(type);
  const nameOf = (kind: Cell['type']): string => {
    const special = specialOf(kind);
    if (special) return text.special[special].name;
    return kind === 'normal' ? text.packs.normal : kind;
  };
  const special = specialOf(type);
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-type`}>{text.packs.type}</Label>
        <Select
          value={type}
          onValueChange={(value) => {
            const kind = kinds.find((known) => known === value);
            if (kind) onChange({ type: kind });
          }}
        >
          <SelectTrigger
            id={`${id}-type`}
            className={cn(
              LIGHT_FIELD,
              'w-full text-base data-[size=default]:h-11'
            )}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {kinds.map((kind) => (
              <SelectItem
                key={kind}
                value={kind}
                className="min-h-11 text-base"
              >
                {nameOf(kind)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {special ? (
          <p className="text-sm">{text.special[special].rule}</p>
        ) : null}
      </div>
      {type === 'bonus' ? (
        <PointsField cell={cell} onChange={onChange} text={text} />
      ) : null}
    </>
  );
}

/** Null when a gift can't bring that. */
const readPoints = (typed: string): number | null => {
  const points = readScore(typed);
  return points !== null && Math.abs(points) <= MAX_POINTS ? points : null;
};

function PointsField({
  cell: { points, price },
  onChange,
  text,
}: TypeBoxProps) {
  const id = useId();
  const [typed, setTyped] = useState(
    points === undefined ? '' : String(points)
  );
  const isBad = typed.trim() !== '' && readPoints(typed) === null;
  const change = (next: string) => {
    setTyped(next);
    onChange({ points: readPoints(next) ?? undefined });
  };
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{text.packs.points}</Label>
      <div className="flex gap-2">
        <KeyButton
          type="button"
          tone="plain"
          aria-label={text.remote.plusMinus}
          // The number keyboard of an iPhone has no minus
          onClick={() => change(flipSign(typed))}
          className={cn(SMALL_KEY, 'w-11')}
        >
          ±
        </KeyButton>
        <Input
          id={id}
          value={typed}
          inputMode="numeric"
          autoComplete="off"
          maxLength={8}
          aria-invalid={isBad}
          aria-describedby={`${id}-about`}
          onChange={({ target }) => change(target.value)}
          className={cn(
            LIGHT_FIELD,
            'h-11 w-32 text-base tabular-nums md:text-base'
          )}
        />
      </div>
      <p
        id={`${id}-about`}
        role="status"
        className={cn(
          'text-sm font-semibold empty:hidden',
          isBad && 'text-destructive'
        )}
      >
        {isBad ? text.packs.badPoints(MAX_POINTS) : null}
        {typed.trim() ? null : text.packs.noPointsYet(price)}
      </p>
    </div>
  );
}
