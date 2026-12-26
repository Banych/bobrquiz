'use client';

import {
  CheckIcon,
  FilmIcon,
  ImageIcon,
  PlusIcon,
  SparklesIcon,
  Trash2Icon,
  Volume2Icon,
} from 'lucide-react';
import type { ClipKind, ClipView } from '@application/dtos/svoyak-clip.dto';
import {
  MAX_CELLS,
  MAX_NAME,
  MAX_THEMES,
  specialOf,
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
  clips: ClipView[];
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
  clips,
  selected,
  onSelect,
  onChange,
  text,
}: PackRoundGridProps) {
  const { packs } = text;
  const { themes } = content.rounds[round];
  /** Of the question and the answer, each kind once. */
  const kindsOf = ({ clip, answerClip }: Cell): ClipKind[] => {
    const kinds = [clip, answerClip].map(
      (ref) => ref && clips.find(({ id }) => id === ref.id)?.kind
    );
    return [...new Set(kinds)].filter((kind) => kind !== undefined);
  };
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
                      kinds={kindsOf(cell)}
                      label={`${themeName}, ${cell.price || packs.cell(index + 1)}`}
                      isBad={hasProblem(problems, position)}
                      isSelected={isSamePosition(selected, position)}
                      onClick={() => onSelect(position)}
                      text={text}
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

const KIND_ICONS = { sound: Volume2Icon, video: FilmIcon, image: ImageIcon };

function CellButton({
  cell: { price, checked, type },
  kinds,
  label,
  isBad,
  isSelected,
  onClick,
  text,
}: {
  cell: Cell;
  kinds: ClipKind[];
  label: string;
  isBad: boolean;
  isSelected: boolean;
  onClick: () => void;
  text: SvoyakText;
}) {
  const { packs } = text;
  const special = specialOf(type);
  const status = [
    isBad && packs.hasProblem,
    special && text.special[special].name,
    checked && packs.isChecked,
    ...kinds.map((kind) => packs.clips.kinds[kind]),
  ];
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
      <span className="flex gap-0.5 empty:hidden">
        {special ? <SparklesIcon aria-hidden /> : null}
        {checked ? <CheckIcon aria-hidden /> : null}
        {kinds.map((kind) => {
          const Icon = KIND_ICONS[kind];
          return <Icon key={kind} aria-hidden />;
        })}
      </span>
    </KeyButton>
  );
}
