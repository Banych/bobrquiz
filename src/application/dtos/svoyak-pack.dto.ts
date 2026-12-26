import { z } from 'zod';
import {
  cellStep,
  MAX_CELLS,
  MAX_PRICE,
  MAX_ROUNDS,
  MAX_THEMES,
  namedStep,
  packProblems,
  type PackCell,
  type PackContent,
  type PackPlace,
  type PackProblem,
} from '@domain/svoyak/pack';
import { jsonErrorLine } from '@lib/json-error';
import { IdSchema, LanguageSchema } from './svoyak.dto';

// Screens, routes and texts import DTOs only, so they find these here
export {
  MAX_CELLS,
  MAX_PRICE,
  MAX_ROUNDS,
  MAX_THEMES,
  PACK_PROBLEM_CODES,
  packWarnings,
  PLAYABLE_TYPES,
  specialOf,
  type PackContent,
  type PackPlace,
  type PackProblem,
  type PackProblemCode,
  type PackWarning,
} from '@domain/svoyak/pack';

export const PACK_JSON_MAX_LENGTH = 500_000;
/** The editor warns above it: the TV has to show the whole question. */
export const LONG_QUESTION = 200;
/** More would help nobody, and one file could hold a hundred thousand. */
const MAX_PROBLEMS = 200;
export const MAX_POINTS = 100_000;
export const MAX_NAME = 80;
export const MAX_QUESTION = 1000;
export const MAX_ANSWER = 200;
export const MAX_NOTE = 1000;
export const MAX_LINK = 500;
export const MAX_SECONDS = 86_400;
const CELL_TYPES = [
  'normal',
  'cat',
  'bonus',
  'double',
  'thief',
  'all',
  'melt',
  'swap',
  'flip',
] as const satisfies readonly PackCell['type'][];

/** Postgres stores neither a NUL nor half of an emoji. */
const isStorable = (value: string): boolean =>
  !/[\p{Cs}\p{Cc}]/u.test(value.replace(/[\n\r\t]/g, ''));

const text = (max: number) => z.string().trim().max(max).refine(isStorable);
/** One line of text that the database can store. */
export const storableLine = (max: number) =>
  text(max).refine((value) => !/[\n\r\t]/.test(value));
const name = storableLine(MAX_NAME).min(1);

const isHttps = (value: string): boolean => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

const seconds = z.int().min(0).max(MAX_SECONDS).optional();
const endsAfterStart = ({ from = 0, to }: { from?: number; to?: number }) =>
  to === undefined || to > from;
const AnswerLinkSchema = z
  .strictObject({
    url: storableLine(MAX_LINK).refine(isHttps),
    from: seconds,
    to: seconds,
  })
  .refine(endsAfterStart, { path: ['to'] });

/** A whole second is too coarse for a melody. */
const tenths = z.number().min(0).max(MAX_SECONDS).multipleOf(0.1).optional();
const ClipRefSchema = z
  .strictObject({ id: IdSchema, from: tenths, to: tenths })
  .refine(endsAfterStart, { path: ['to'] });

const questionFields = {
  // Missing ones are stored empty; `packProblems` names them
  question: text(MAX_QUESTION).default(''),
  answer: text(MAX_ANSWER).default(''),
  answerLink: AnswerLinkSchema.optional(),
};

const CellSchema = z.strictObject({
  price: z.int().min(1).max(MAX_PRICE),
  type: z.enum(CELL_TYPES).default('normal'),
  ...questionFields,
  note: text(MAX_NOTE).optional(),
  points: z.int().min(-MAX_POINTS).max(MAX_POINTS).optional(),
  clip: ClipRefSchema.optional(),
  answerClip: ClipRefSchema.optional(),
  checked: z.boolean().optional(),
});
const ThemeSchema = z.strictObject({
  name,
  cells: z.array(CellSchema).max(MAX_CELLS),
});
const RoundSchema = z.strictObject({
  name,
  noMinus: z.boolean().optional(),
  surprises: z
    .int()
    .min(0)
    .max(MAX_THEMES * MAX_CELLS)
    .optional(),
  themes: z.array(ThemeSchema).max(MAX_THEMES),
});

/** The format of a pasted pack: "Import format" in the mode's design. */
export const PackImportSchema = z.strictObject({
  title: name,
  rounds: z.array(RoundSchema).max(MAX_ROUNDS),
  supergame: z
    .strictObject({
      themes: z.array(z.strictObject({ name, ...questionFields })).max(10),
    })
    .optional(),
}) satisfies z.ZodType<PackContent>;

const fieldOf = (value: unknown, key: PropertyKey): unknown =>
  typeof value === 'object' && value !== null && Object.hasOwn(value, key)
    ? (value as Record<PropertyKey, unknown>)[key]
    : undefined;

const listOf = (value: unknown, key: string, max: number): unknown[] => {
  const list = fieldOf(value, key);
  return Array.isArray(list) ? list.slice(0, max) : [];
};

/** Which round, theme and cell a path of the file goes through. */
const placeOf = (raw: unknown, path: PropertyKey[]): PackPlace => {
  const place: PackPlace = {};
  if (path[0] === 'supergame') place.supergame = true;
  let value = raw;
  path.forEach((key, at) => {
    value = fieldOf(value, key);
    if (typeof key !== 'number') return;
    const list = path[at - 1];
    if (list === 'rounds') place.round = namedStep(key, fieldOf(value, 'name'));
    if (list === 'themes') place.theme = namedStep(key, fieldOf(value, 'name'));
    if (list === 'cells') place.cell = cellStep(key, fieldOf(value, 'price'));
  });
  return place;
};

const MAX_DETAIL = 60;
const LISTS: unknown[] = ['rounds', 'themes', 'cells'];

const toProblems = (raw: unknown, issue: z.core.$ZodIssue): PackProblem[] => {
  const { path } = issue;
  const last = path.at(-1);
  // `packProblems` names every bad price
  if (last === 'price') return [];
  const place = placeOf(raw, path);
  const field = typeof last === 'string' ? { detail: last } : {};
  switch (issue.code) {
    case 'unrecognized_keys':
      return issue.keys.slice(0, MAX_PROBLEMS).map((key) => ({
        place,
        code: 'unknownField',
        detail: key.slice(0, MAX_DETAIL),
      }));
    case 'invalid_type': {
      if (path.reduce<unknown>(fieldOf, raw) !== undefined)
        return [{ place, code: 'wrongType', ...field }];
      const code = LISTS.includes(last) ? 'none' : 'badValue';
      return [{ place, code, ...field }];
    }
    case 'too_big': {
      const limit = Number(issue.maximum);
      if (issue.origin === 'array')
        return [{ place, code: 'tooMany', ...field, limit }];
      if (issue.origin === 'string')
        return [{ place, code: 'tooLong', ...field, limit }];
      return [{ place, code: 'badValue', ...field, limit }];
    }
    default:
      return [{ place, code: 'badValue', ...field }];
  }
};

/** A text that is there but unusable is not a missing one. */
const sketchText = (value: unknown): string => {
  if (typeof value === 'string') return value;
  return value === undefined ? '' : '?';
};

const sketchPrice = (value: unknown): number =>
  typeof value === 'number' ? value : 0;

/**
 * As much of the file as can be shown, so that the board and what is missing
 * on it appear although something else is wrong.
 */
const sketch = (raw: unknown): PackContent => ({
  title: sketchText(fieldOf(raw, 'title')),
  rounds: listOf(raw, 'rounds', MAX_ROUNDS).map((round) => ({
    name: sketchText(fieldOf(round, 'name')),
    noMinus: fieldOf(round, 'noMinus') === true,
    surprises: sketchPrice(fieldOf(round, 'surprises')),
    themes: listOf(round, 'themes', MAX_THEMES).map((theme) => ({
      name: sketchText(fieldOf(theme, 'name')),
      cells: listOf(theme, 'cells', MAX_CELLS).map((cell) => {
        const type = fieldOf(cell, 'type');
        return {
          price: sketchPrice(fieldOf(cell, 'price')),
          type: CELL_TYPES.find((known) => known === type) ?? 'normal',
          question: sketchText(fieldOf(cell, 'question')),
          answer: sketchText(fieldOf(cell, 'answer')),
        };
      }),
    })),
  })),
});

/** One problem per place and field: the first says it best. */
const withoutRepeats = (problems: PackProblem[]): PackProblem[] => {
  const seen = new Set<string>();
  return problems.filter(({ place, code, detail }) => {
    const steps = [place.round, place.theme, place.cell].map(
      (step) => step?.index
    );
    const key = JSON.stringify([steps, place.supergame, detail ?? code]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** Chat answers often come as a code block. */
const withoutFence = (pasted: string): string =>
  pasted.replace(/^\s*```\w*[ \t]*(?=\r?\n)/, '').replace(/\n```\s*$/, '\n');

const HIDDEN_IN_TEXT = ['checked', 'clip', 'answerClip'];

/**
 * A pack as text to read, copy and paste again, without the host's ticks and
 * clips: `withKeptExtras` puts them back.
 * Without the line breaks when they would make it longer than what can be read.
 */
export const packText = (content: PackContent): string => {
  const hideExtras = (key: string, value: unknown) =>
    HIDDEN_IN_TEXT.includes(key) ? undefined : value;
  const indented = JSON.stringify(content, hideExtras, 2);
  return indented.length > PACK_JSON_MAX_LENGTH
    ? JSON.stringify(content, hideExtras)
    : indented;
};

export type ReadPack = {
  /** Null when the file must be corrected before it can be stored. */
  content: PackContent | null;
  /** What to show of it; null when nothing could be read. */
  preview: PackContent | null;
  /** All of them; a game can start only when there are none. */
  problems: PackProblem[];
};

/** Reads a pasted pack, in the browser for the preview and on the server. */
export function readPack(json: string): ReadPack {
  const failed = (problem: Omit<PackProblem, 'place'>): ReadPack => ({
    content: null,
    preview: null,
    problems: [{ place: {}, ...problem }],
  });
  if (json.length > PACK_JSON_MAX_LENGTH)
    return failed({ code: 'tooLong', limit: PACK_JSON_MAX_LENGTH });

  const pasted = withoutFence(json);
  const errorLine = jsonErrorLine(pasted);
  if (errorLine !== null)
    return failed({ code: 'notJson', detail: String(errorLine) });
  const raw: unknown = JSON.parse(pasted);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    return failed({ code: 'wrongType' });

  const read = PackImportSchema.safeParse(raw);
  if (read.success) {
    const content = read.data;
    return { content, preview: content, problems: packProblems(content) };
  }
  const preview = sketch(raw);
  const problems = withoutRepeats([
    ...read.error.issues.flatMap((issue) => toProblems(raw, issue)),
    ...packProblems(preview),
  ]);
  return { content: null, preview, problems: problems.slice(0, MAX_PROBLEMS) };
}

export const CreateGameRequestSchema = z.object({
  packId: IdSchema,
  tvLanguage: LanguageSchema,
});

/** The pack in the import format, ticks and clips included: the server reads it again. */
export const SavePackRequestSchema = z.object({
  json: z.string().max(PACK_JSON_MAX_LENGTH),
});
