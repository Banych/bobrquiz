import {
  MAX_CELLS,
  MAX_PRICE,
  MAX_ROUNDS,
  MAX_THEMES,
  type PackContent,
  type PackProblem,
} from '@application/dtos/svoyak-pack.dto';

/**
 * The editor's changes to a pack. Each returns a new pack and leaves the given
 * one alone; adding above a limit returns the same pack.
 */

type Round = PackContent['rounds'][number];
type Theme = Round['themes'][number];
export type Cell = Theme['cells'][number];
export type CellPosition = { round: number; theme: number; cell: number };

/** "round 1" as a name of its own: "Round 1". */
export const capitalized = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);

const replaceAt = <T>(list: T[], index: number, change: (item: T) => T): T[] =>
  list.map((item, at) => (at === index ? change(item) : item));

const without = <T>(list: T[], index: number): T[] =>
  list.filter((_, at) => at !== index);

export const changeRound = (
  content: PackContent,
  round: number,
  change: Partial<Round>
): PackContent => ({
  ...content,
  rounds: replaceAt(content.rounds, round, (old) => ({ ...old, ...change })),
});

export const changeTheme = (
  content: PackContent,
  round: number,
  theme: number,
  change: Partial<Theme>
): PackContent =>
  changeRound(content, round, {
    themes: replaceAt(content.rounds[round].themes, theme, (old) => ({
      ...old,
      ...change,
    })),
  });

/** A tick is about the question and its answer: a new text takes it away. */
export const changeCell = (
  content: PackContent,
  { round, theme, cell }: CellPosition,
  change: Partial<Cell>
): PackContent => {
  const isNewText = 'question' in change || 'answer' in change;
  return changeTheme(content, round, theme, {
    cells: replaceAt(
      content.rounds[round].themes[theme].cells,
      cell,
      (old) => ({ ...old, ...(isNewText && { checked: false }), ...change })
    ),
  });
};

const emptyCell = (price: number): Cell => ({
  price: Math.min(price, MAX_PRICE),
  type: 'normal',
  question: '',
  answer: '',
});

/** 100 to 500 in the first round, 200 to 1000 in the second, and so on. */
const usualCells = (round: number): Cell[] =>
  [1, 2, 3, 4, 5].map((step) => emptyCell(step * 100 * (round + 1)));

const nextPrice = (cells: Cell[]): number => {
  const [previous = 0, last = 0] = [cells.at(-2)?.price, cells.at(-1)?.price];
  if (last <= 0) return 100;
  return last + (last > previous ? last - previous : last);
};

export const addCell = (
  content: PackContent,
  round: number,
  theme: number
): PackContent => {
  const { cells } = content.rounds[round].themes[theme];
  if (cells.length >= MAX_CELLS) return content;
  return changeTheme(content, round, theme, {
    cells: [...cells, emptyCell(nextPrice(cells))],
  });
};

export const addTheme = (
  content: PackContent,
  round: number,
  name: string
): PackContent => {
  const { themes } = content.rounds[round];
  if (themes.length >= MAX_THEMES) return content;
  const cells =
    themes.at(-1)?.cells.map(({ price }) => emptyCell(price)) ??
    usualCells(round);
  return changeRound(content, round, { themes: [...themes, { name, cells }] });
};

export const addRound = (
  content: PackContent,
  name: string,
  themeName: string
): PackContent => {
  const { rounds } = content;
  if (rounds.length >= MAX_ROUNDS) return content;
  const themes = [{ name: themeName, cells: usualCells(rounds.length) }];
  return { ...content, rounds: [...rounds, { name, themes }] };
};

export const newPack = (
  title: string,
  roundName: string,
  themeName: string
): PackContent => addRound({ title, rounds: [] }, roundName, themeName);

export const removeCell = (
  content: PackContent,
  { round, theme, cell }: CellPosition
): PackContent =>
  changeTheme(content, round, theme, {
    cells: without(content.rounds[round].themes[theme].cells, cell),
  });

export const removeTheme = (
  content: PackContent,
  round: number,
  theme: number
): PackContent =>
  changeRound(content, round, {
    themes: without(content.rounds[round].themes, theme),
  });

export const removeRound = (
  content: PackContent,
  round: number
): PackContent => ({ ...content, rounds: without(content.rounds, round) });

const allCells = ({ rounds }: PackContent): Cell[] =>
  rounds.flatMap(({ themes }) => themes.flatMap(({ cells }) => cells));

/** Nothing would be lost by replacing it. */
export const isBlank = (content: PackContent): boolean =>
  !content.supergame &&
  allCells(content).every(
    ({ question, answer, clip, answerClip, answerLink }) =>
      !(question + answer).trim() && !clip && !answerClip && !answerLink
  );

/** The cells that use each clip, by its id, in playing order. */
export const clipUses = ({
  rounds,
}: PackContent): Map<string, CellPosition[]> => {
  const uses = new Map<string, CellPosition[]>();
  rounds.forEach(({ themes }, round) =>
    themes.forEach(({ cells }, theme) =>
      cells.forEach(({ clip, answerClip }, cell) => {
        // Once, also when the question and the answer have the same one
        for (const id of new Set([clip?.id, answerClip?.id])) {
          if (!id) continue;
          uses.set(id, [...(uses.get(id) ?? []), { round, theme, cell }]);
        }
      })
    )
  );
  return uses;
};

/** Written questions whose facts nobody has checked, in playing order. */
export const uncheckedCells = ({ rounds }: PackContent): CellPosition[] =>
  rounds.flatMap(({ themes }, round) =>
    themes.flatMap(({ cells }, theme) =>
      cells.flatMap(({ question, checked }, cell) =>
        question.trim() && !checked ? [{ round, theme, cell }] : []
      )
    )
  );

/** The cell a problem is about; null when it is about something larger. */
export const positionOf = ({
  place: { supergame, round, theme, cell },
}: PackProblem): CellPosition | null =>
  !supergame && round && theme && cell
    ? { round: round.index, theme: theme.index, cell: cell.index }
    : null;

export const isSamePosition = (
  a: CellPosition | null,
  b: CellPosition | null
): boolean =>
  a?.round === b?.round && a?.theme === b?.theme && a?.cell === b?.cell;

export const hasProblem = (
  problems: PackProblem[],
  position: CellPosition
): boolean =>
  problems.some((problem) => isSamePosition(positionOf(problem), position));

const textKey = ({ question, answer }: Cell): string =>
  JSON.stringify([question.trim(), answer.trim()]);

/** What a pack as text leaves out. */
type Extras = Pick<Cell, 'checked' | 'clip' | 'answerClip'>;

/**
 * A pasted pack with the ticks and clips of the packs it replaces, where the
 * question and the answer are the same. The first of them that has the question
 * decides. Those in the pasted text itself don't count: a question may have been
 * rewritten under a tick, and a clip may be another pack's.
 *
 * Cells with the same text get their clips in order. Empty cells get none:
 * nothing tells which of them a clip was in.
 */
export const withKeptExtras = (
  replaced: PackContent[],
  pasted: PackContent
): PackContent => {
  const kept = replaced.map((content) => {
    const byText = new Map<string, Cell[]>();
    for (const cell of allCells(content)) {
      const key = textKey(cell);
      byText.set(key, [...(byText.get(key) ?? []), cell]);
    }
    return byText;
  });
  const timesSeen = new Map<string, number>();
  const extrasOf = (cell: Cell): Extras => {
    const key = textKey(cell);
    const at = timesSeen.get(key) ?? 0;
    timesSeen.set(key, at + 1);
    const same = kept.find((byText) => byText.has(key))?.get(key) ?? [];
    const hasText = (cell.question + cell.answer).trim() !== '';
    const source = hasText ? same[at] : undefined;
    return {
      checked: same.some(({ checked }) => checked),
      clip: source?.clip,
      answerClip: source?.answerClip,
    };
  };
  return {
    ...pasted,
    rounds: pasted.rounds.map((round) => ({
      ...round,
      themes: round.themes.map((theme) => ({
        ...theme,
        cells: theme.cells.map((cell) => ({ ...cell, ...extrasOf(cell) })),
      })),
    })),
  };
};
