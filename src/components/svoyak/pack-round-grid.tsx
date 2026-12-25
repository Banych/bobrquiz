'use client';

import { CheckIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import {
  MAX_CELLS,
  MAX_NAME,
  MAX_THEMES,
  type PackContent,
  type PackProblem,
} from '@application/dtos/svoyak-pack.dto';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  addCell,
  addTheme,
  capitalized,
  changeTheme,
  hasProblem,
  isSamePosition,
  removeTheme,
  type Cell,
  type CellPosition,
} from '@lib/svoyak-pack-edit';
import type { SvoyakText } from '@lib/svoyak-text';
import { ConfirmButton } from './confirm-button';
import { KeyButton, SMALL_KEY } from './key-button';

type PackRoundGridProps = {
  content: PackContent;
  round: number;
  problems: PackProblem[];
  selected: CellPosition | null;
  onSelect: (position: CellPosition | null) => void;
  onChange: (content: PackContent) => void;
  text: SvoyakText;
};

/** The board of one round: a row for each theme, a button for each cell. */
export function PackRoundGrid({
  content,
  round,
  problems,
  selected,
  onSelect,
  onChange,
  text,
}: PackRoundGridProps) {
  const { packs } = text;
  const { themes } = content.rounds[round];
  return (
    <div className="space-y-3">
      <ul className="space-y-4">
        {themes.map(({ name, cells }, theme) => {
          const themeName = name || packs.theme(theme + 1);
          return (
            <li key={theme} className="space-y-1.5">
              <div className="flex gap-2">
                <Input
                  value={name}
                  maxLength={MAX_NAME}
                  aria-label={`${packs.themeName}, ${theme + 1}`}
                  aria-invalid={!name.trim()}
                  onChange={(event) =>
                    onChange(
                      changeTheme(content, round, theme, {
                        name: event.target.value,
                      })
                    )
                  }
                  // Looks like a heading until it is typed in or has a mistake
                  className="h-11 rounded-xl border-2 border-transparent px-2 text-base font-extrabold shadow-none hover:border-input focus-visible:bg-white md:text-base"
                />
                <ConfirmButton
                  variant="ghost"
                  label={<Trash2Icon aria-hidden />}
                  aria-label={packs.removeTheme(themeName)}
                  title={packs.removeTheme(themeName)}
                  detail={packs.removeQuestionsDetail}
                  confirm={packs.confirmRemove}
                  cancel={text.cancel}
                  onConfirm={() => {
                    onSelect(null);
                    onChange(removeTheme(content, round, theme));
                  }}
                  className="size-11 rounded-xl text-destructive hover:text-destructive"
                />
              </div>
              <div className="grid grid-cols-5 gap-x-2 gap-y-3 pb-1 sm:grid-cols-8">
                {cells.map((cell, index) => {
                  const position = { round, theme, cell: index };
                  return (
                    <CellButton
                      key={index}
                      cell={cell}
                      label={`${themeName}, ${cell.price || packs.cell(index + 1)}`}
                      isBad={hasProblem(problems, position)}
                      isSelected={isSamePosition(selected, position)}
                      onClick={() => onSelect(position)}
                      packs={packs}
                    />
                  );
                })}
                {cells.length < MAX_CELLS ? (
                  <KeyButton
                    tone="plain"
                    aria-label={packs.addCell(themeName)}
                    onClick={() => {
                      onChange(addCell(content, round, theme));
                      onSelect({ round, theme, cell: cells.length });
                    }}
                    className="rounded-xl"
                  >
                    <PlusIcon aria-hidden />
                  </KeyButton>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {themes.length < MAX_THEMES ? (
        <KeyButton
          tone="plain"
          onClick={() =>
            onChange(
              addTheme(
                content,
                round,
                capitalized(packs.theme(themes.length + 1))
              )
            )
          }
          className={SMALL_KEY}
        >
          {packs.addTheme}
        </KeyButton>
      ) : null}
    </div>
  );
}

function CellButton({
  cell: { price, checked },
  label,
  isBad,
  isSelected,
  onClick,
  packs,
}: {
  cell: Cell;
  label: string;
  isBad: boolean;
  isSelected: boolean;
  onClick: () => void;
  packs: SvoyakText['packs'];
}) {
  const status = [isBad && packs.hasProblem, checked && packs.isChecked];
  return (
    <KeyButton
      tone={isSelected ? 'main' : 'plain'}
      aria-pressed={isSelected}
      aria-label={[label, ...status].filter(Boolean).join(', ')}
      onClick={onClick}
      className={cn(
        'flex-col gap-0 rounded-xl px-0.5 text-base font-black tabular-nums sm:text-lg',
        price >= 100_000 && 'text-xs',
        // The open one stays pushed in
        isSelected && 'translate-y-1 shadow-none active:shadow-none',
        isBad && 'border-2 border-destructive [--side:var(--destructive)]',
        isBad && !isSelected && 'text-destructive'
      )}
    >
      {price || '?'}
      {checked ? <CheckIcon aria-hidden /> : null}
    </KeyButton>
  );
}
