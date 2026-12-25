'use client';

import { CheckIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import {
  MAX_CELLS,
  MAX_NAME,
  MAX_THEMES,
  type PackContent,
  type PackProblem,
} from '@application/dtos/svoyak-pack.dto';
import { Button } from '@/components/ui/button';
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
      <ul className="space-y-3">
        {themes.map(({ name, cells }, theme) => {
          const themeName = name || packs.theme(theme + 1);
          return (
            <li key={theme} className="space-y-2 rounded-xl border p-3">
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
                  className="h-11 font-semibold"
                />
                <ConfirmButton
                  variant="outline"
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
                  className="size-11 text-destructive"
                />
              </div>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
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
                  <Button
                    variant="outline"
                    aria-label={packs.addCell(themeName)}
                    onClick={() => {
                      onChange(addCell(content, round, theme));
                      onSelect({ round, theme, cell: cells.length });
                    }}
                    className="h-12 border-dashed"
                  >
                    <PlusIcon aria-hidden />
                  </Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {themes.length < MAX_THEMES ? (
        <Button
          variant="outline"
          onClick={() =>
            onChange(
              addTheme(
                content,
                round,
                capitalized(packs.theme(themes.length + 1))
              )
            )
          }
          className="h-12 w-full border-dashed text-base"
        >
          {packs.addTheme}
        </Button>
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
    <Button
      variant={isSelected ? 'default' : 'outline'}
      aria-pressed={isSelected}
      aria-label={[label, ...status].filter(Boolean).join(', ')}
      onClick={onClick}
      className={cn(
        'h-12 gap-1 px-1 text-base font-bold tabular-nums',
        isBad && 'border-2 border-destructive',
        isBad && !isSelected && 'text-destructive'
      )}
    >
      {price || '?'}
      {checked ? <CheckIcon aria-hidden /> : null}
    </Button>
  );
}
