'use client';

import type { Language } from '@application/dtos/svoyak.dto';
import type { PackProblem } from '@application/dtos/svoyak-pack.dto';
import { positionOf, type CellPosition } from '@lib/svoyak-pack-edit';
import { placeText, problemText, svoyakText } from '@lib/svoyak-text';

/** What stops a pack from being played. A tap on a line opens its cell. */
export function PackProblems({
  problems,
  language,
  onSelect,
}: {
  problems: PackProblem[];
  language: Language;
  onSelect?: (position: CellPosition) => void;
}) {
  const { packs } = svoyakText[language];
  if (problems.length === 0)
    return (
      <p role="status" className="font-semibold">
        {packs.noProblems}. {packs.checkFacts}
      </p>
    );
  return (
    <section className="space-y-2 rounded-xl border border-destructive p-4">
      <h2 className="text-xl font-semibold text-destructive">
        {packs.problemCount(problems.length)}
      </h2>
      <ul className="max-h-60 list-inside list-disc space-y-1 overflow-y-auto">
        {problems.map((problem, index) => {
          const position = onSelect ? positionOf(problem) : null;
          const place = placeText(language, problem.place);
          return (
            <li key={index} className="break-words">
              {onSelect && position ? (
                <button
                  type="button"
                  onClick={() => onSelect(position)}
                  className="rounded-sm text-left font-semibold underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  {place}
                </button>
              ) : (
                <span className="font-semibold">{place}</span>
              )}
              : {problemText(language, problem)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
