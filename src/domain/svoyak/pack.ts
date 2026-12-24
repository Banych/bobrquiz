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
  | 'melt';

/** Shown with the right answer; `from` and `to` are seconds of a video. */
export type AnswerLink = { url: string; from?: number; to?: number };

export type PackCell = {
  price: number;
  type: CellType;
  question: string;
  answer: string;
  /** For the host only. */
  note?: string;
  points?: number;
  clipId?: string;
  answerClipId?: string;
  answerLink?: AnswerLink;
};

export type PackTheme = { name: string; cells: PackCell[] };
export type PackRound = { name: string; themes: PackTheme[] };

export type SupergameTheme = Pick<
  PackCell,
  'question' | 'answer' | 'clipId' | 'answerClipId' | 'answerLink'
> & { name: string };

export type PackContent = {
  title: string;
  rounds: PackRound[];
  supergame?: { themes: SupergameTheme[] };
};

/** `path` names the place the way the host sees it: "Round 1, Бобры, 300". */
export type PackProblem = { path: string; message: string };

export const MAX_ROUNDS = 20;
export const MAX_THEMES = 8;
export const MAX_CELLS = 8;

const countProblem = (
  path: string,
  what: string,
  count: number,
  max: number
): PackProblem[] => {
  if (count === 0) return [{ path, message: `there are no ${what}` }];
  if (count > max) {
    return [{ path, message: `at most ${max} ${what} are allowed` }];
  }
  return [];
};

const cellProblems = (path: string, cell: PackCell): PackProblem[] => {
  const messages: string[] = [];
  if (!Number.isInteger(cell.price) || cell.price < 1) {
    messages.push('price must be a whole number above 0');
  }
  if (cell.type !== 'normal') {
    messages.push('special cells are not supported yet');
  }
  if (!cell.question.trim()) messages.push('question is missing');
  if (!cell.answer.trim() && cell.type !== 'bonus') {
    messages.push('answer is missing');
  }
  return messages.map((message) => ({ path, message }));
};

/** Everything that stops this pack from being played; empty when it is ready. */
export const packProblems = (content: PackContent): PackProblem[] => [
  ...countProblem('Pack', 'rounds', content.rounds.length, MAX_ROUNDS),
  ...content.rounds.flatMap((round) => [
    ...countProblem(round.name, 'themes', round.themes.length, MAX_THEMES),
    ...round.themes.flatMap((theme) => {
      const path = `${round.name}, ${theme.name}`;
      return [
        ...countProblem(path, 'cells', theme.cells.length, MAX_CELLS),
        ...theme.cells.flatMap((cell) =>
          cellProblems(`${path}, ${cell.price}`, cell)
        ),
      ];
    }),
  ]),
];
