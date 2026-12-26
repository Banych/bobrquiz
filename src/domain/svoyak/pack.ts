/**
 * The content of a svoyak («Своя игра») game: what the host prepares.
 * Spec: docs/progress/plans/2026-12-24-svoyak-mode-design.md
 */

export type CellType =
  | 'normal'
  | 'cat'
  | 'bonus'
  | 'double'
  | 'thief'
  | 'all'
  | 'melt'
  | 'swap'
  | 'flip';

export const SPECIAL_TYPES = [
  'all',
  'bonus',
  'cat',
  'double',
  'flip',
  'melt',
  'swap',
  'thief',
] as const satisfies readonly CellType[];
export type SpecialType = (typeof SPECIAL_TYPES)[number];

export const specialOf = (type: CellType): SpecialType | null =>
  SPECIAL_TYPES.find((special) => special === type) ?? null;

/**
 * The special cells that can be played so far; the rest stop a pack. `all` has
 * its rules, but no screen shows it yet.
 */
export const PLAYABLE_TYPES: readonly SpecialType[] = SPECIAL_TYPES.filter(
  (type) => type !== 'all'
);

/** A right answer to them may change scores instead of bringing the price. */
export const SCORE_CHANGERS: readonly CellType[] = ['flip', 'swap'];

/**
 * What a random surprise may be: a gift needs a text of its own, and those that
 * change scores are too strong to come by chance.
 */
export const RANDOM_TYPES: readonly SpecialType[] = PLAYABLE_TYPES.filter(
  (type) => type !== 'bonus' && !SCORE_CHANGERS.includes(type)
);

/** Shown with the right answer; `from` and `to` are seconds of a video. */
export type AnswerLink = { url: string; from?: number; to?: number };

/** An uploaded file; `from` and `to` are the seconds to play, with one decimal. */
export type ClipRef = { id: string; from?: number; to?: number };

export type PackCell = {
  price: number;
  type: CellType;
  question: string;
  answer: string;
  /** For the host only. */
  note?: string;
  /** What a gift (`bonus`) brings, also less than 0; its price when missing. */
  points?: number;
  clip?: ClipRef;
  answerClip?: ClipRef;
  answerLink?: AnswerLink;
  /** The host has checked the facts. Never stops a game. */
  checked?: boolean;
};

export type PackTheme = { name: string; cells: PackCell[] };
export type PackRound = {
  name: string;
  /** A wrong answer costs nothing. */
  noMinus?: boolean;
  /** How many normal cells turn into special ones at the start. */
  surprises?: number;
  themes: PackTheme[];
};

export type SupergameTheme = Pick<
  PackCell,
  'question' | 'answer' | 'clip' | 'answerClip' | 'answerLink'
> & { name: string };

export type PackContent = {
  title: string;
  rounds: PackRound[];
  supergame?: { themes: SupergameTheme[] };
};

/** A leaking price loses a fifth each time this long has passed. */
export const MELT_STEP_MS = 5000;

/**
 * A press may be this much earlier than the server thinks: the phone counts from
 * when it showed the button, and may learn of the opening from a poll.
 */
export const MELT_GRACE_MS = 2500;

/** What is left of a `melt` cell's price: never less than a fifth. */
export const meltedPrice = (price: number, openMs: number): number => {
  const lost = Math.min(4, Math.max(0, Math.floor(openMs / MELT_STEP_MS)));
  return Math.max(1, Math.round((price * (5 - lost)) / 5));
};

export const giftPoints = ({ points, price }: PackCell): number =>
  points ?? price;

export const PACK_PROBLEM_CODES = [
  'notJson',
  'tooLong',
  'unknownField',
  'wrongType',
  'badValue',
  'questionMissing',
  'answerMissing',
  'badPrice',
  'none',
  'tooMany',
  'notSupportedYet',
] as const;
export type PackProblemCode = (typeof PACK_PROBLEM_CODES)[number];

/** Counts from 0; `label` is its name or price, when it has a usable one. */
export type PlaceStep = { index: number; label?: string };
export type PackPlace = {
  supergame?: true;
  round?: PlaceStep;
  theme?: PlaceStep;
  cell?: PlaceStep;
};

/** People see a text chosen by `code`, in their language. */
export type PackProblem = {
  place: PackPlace;
  code: PackProblemCode;
  /** The field, the line or the kind of cell. */
  detail?: string;
  limit?: number;
};

export const MAX_ROUNDS = 20;
export const MAX_THEMES = 8;
export const MAX_CELLS = 8;
export const MAX_PRICE = 100_000;

const isPrice = (price: unknown): price is number =>
  Number.isInteger(price) && Number(price) >= 1 && Number(price) <= MAX_PRICE;

/** A name in a place stays short, whatever was pasted. */
const MAX_LABEL = 80;

export const namedStep = (index: number, name: unknown): PlaceStep =>
  typeof name === 'string' && name.trim()
    ? { index, label: name.trim().slice(0, MAX_LABEL) }
    : { index };

export const cellStep = (index: number, price: unknown): PlaceStep =>
  isPrice(price) ? { index, label: String(price) } : { index };

/** For logs and developers: "Round 1, Бобры, 300: questionMissing". */
export const describeProblem = ({
  place,
  code,
  detail,
}: PackProblem): string => {
  const steps = (['round', 'theme', 'cell'] as const).flatMap((what) => {
    const step = place[what];
    return step ? [step.label ?? `${what} ${step.index + 1}`] : [];
  });
  const where = steps.join(', ') || 'Pack';
  return `${where}: ${code}${detail ? ` (${detail})` : ''}`;
};

const countProblem = (
  place: PackPlace,
  detail: 'rounds' | 'themes' | 'cells',
  count: number,
  limit: number
): PackProblem[] => {
  if (count === 0) return [{ place, code: 'none', detail }];
  if (count > limit) return [{ place, code: 'tooMany', detail, limit }];
  return [];
};

const cellProblems = (place: PackPlace, cell: PackCell): PackProblem[] => {
  const problems: PackProblem[] = [];
  if (!isPrice(cell.price)) {
    problems.push({ place, code: 'badPrice', limit: MAX_PRICE });
  }
  const special = specialOf(cell.type);
  if (special && !PLAYABLE_TYPES.includes(special)) {
    problems.push({ place, code: 'notSupportedYet', detail: cell.type });
  }
  if (!cell.question.trim()) problems.push({ place, code: 'questionMissing' });
  if (!cell.answer.trim() && cell.type !== 'bonus') {
    problems.push({ place, code: 'answerMissing' });
  }
  return problems;
};

type CellPlace = { theme: number; cell: number };

const cellsWhere = (
  { themes }: PackRound,
  matches: (cell: PackCell) => boolean
): CellPlace[] =>
  themes.flatMap(({ cells }, theme) =>
    cells.flatMap((given, cell) => (matches(given) ? [{ theme, cell }] : []))
  );

/** Those that a random surprise may take. */
export const normalCells = (round: PackRound): CellPlace[] =>
  cellsWhere(round, ({ type }) => type === 'normal');

const roundRuleProblems = (
  place: PackPlace,
  round: PackRound
): PackProblem[] => {
  const limit = normalCells(round).length;
  return (round.surprises ?? 0) > limit
    ? [{ place, code: 'tooMany', detail: 'surprises', limit }]
    : [];
};

/** What the host should think about; never stops a game. */
export type PackWarning = {
  place: PackPlace;
  code: 'repeated' | 'inLastRound';
  special: SpecialType;
};

/** Cells that change scores decide a game when there are many, or late ones. */
export const packWarnings = ({ rounds }: PackContent): PackWarning[] => {
  const seen = new Set<CellType>();
  return rounds.flatMap((round, roundIndex) =>
    cellsWhere(round, ({ type }) => SCORE_CHANGERS.includes(type)).flatMap(
      ({ theme, cell }) => {
        const { name, cells } = round.themes[theme];
        const { type, price } = cells[cell];
        const special = specialOf(type);
        if (!special) return [];
        const place = {
          round: namedStep(roundIndex, round.name),
          theme: namedStep(theme, name),
          cell: cellStep(cell, price),
        };
        const isRepeated = seen.has(type);
        seen.add(type);
        const codes = [
          ...(isRepeated ? (['repeated'] as const) : []),
          ...(roundIndex === rounds.length - 1
            ? (['inLastRound'] as const)
            : []),
        ];
        return codes.map((code) => ({ place, code, special }));
      }
    )
  );
};

/**
 * Everything that stops this pack from being played; empty when it is ready.
 * A supergame is kept, but not played yet, so nothing in it counts.
 */
export const packProblems = (content: PackContent): PackProblem[] => [
  ...countProblem({}, 'rounds', content.rounds.length, MAX_ROUNDS),
  ...content.rounds.flatMap((round, roundIndex) => {
    const inRound = { round: namedStep(roundIndex, round.name) };
    return [
      ...roundRuleProblems(inRound, round),
      ...countProblem(inRound, 'themes', round.themes.length, MAX_THEMES),
      ...round.themes.flatMap((theme, themeIndex) => {
        const inTheme = {
          ...inRound,
          theme: namedStep(themeIndex, theme.name),
        };
        return [
          ...countProblem(inTheme, 'cells', theme.cells.length, MAX_CELLS),
          ...theme.cells.flatMap((cell, cellIndex) =>
            cellProblems(
              { ...inTheme, cell: cellStep(cellIndex, cell.price) },
              cell
            )
          ),
        ];
      }),
    ];
  }),
];
