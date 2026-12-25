import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { PublicView } from '@application/dtos/svoyak.dto';

/**
 * Puts a broadcast state on the screen when it is newer than what is shown.
 * Cancels the poll in flight first: its answer may be older. A poll that starts
 * later replaces whatever is shown, so a forged state lasts one poll at most.
 */
export async function showNewer<T>(
  client: QueryClient,
  queryKey: QueryKey,
  version: number,
  versionOf: (shown: T) => number,
  update: (shown: T | undefined) => T | undefined
): Promise<boolean> {
  const isNews = () => {
    const shown = client.getQueryData<T>(queryKey);
    return shown === undefined || versionOf(shown) < version;
  };
  if (!isNews()) return false;
  await client.cancelQueries({ queryKey });
  // Another state may have come first while waiting
  if (!isNews()) return false;
  client.setQueryData<T>(queryKey, update);
  return true;
}

const PHASES: readonly PublicView['phase'][] = [
  'lobby',
  'board',
  'question',
  'roundEnd',
  'finished',
];

type Fields = Partial<Record<string, unknown>>;

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null;

/** Above what the server sends, and small enough for every screen. */
const MAX_TEXT = 200;
/** The QR code cannot hold a long one, and fails the whole page. */
const MAX_CODE = 20;
const MAX_LIST = 100;
const MAX_BOARD_SIDE = 20;

const isText = (value: unknown, max = MAX_TEXT): value is string =>
  typeof value === 'string' && value.length <= max;

const isTextOrNull = (value: unknown): boolean =>
  value === null || isText(value);

const isListOf = (
  value: unknown,
  max: number,
  check: (item: Fields) => boolean
): boolean =>
  Array.isArray(value) &&
  value.length <= max &&
  value.every((item) => isObject(item) && check(item));

const isQuestion = (value: unknown): boolean =>
  value === null ||
  (isObject(value) &&
    isTextOrNull(value.theme) &&
    Number.isFinite(value.price) &&
    isTextOrNull(value.openingId) &&
    Array.isArray(value.mayPress) &&
    (value.winner === null ||
      (isObject(value.winner) && isText(value.winner.seatId))));

/**
 * Anyone can send on a game's channel, and a broken state would break the page
 * for good. Checks only what the screens rely on, without the zod schema, so
 * phones don't have to load it.
 */
export const isViewOf = (
  gameId: string,
  payload: unknown
): payload is PublicView =>
  isObject(payload) &&
  payload.gameId === gameId &&
  Number.isFinite(payload.version) &&
  isText(payload.joinCode, MAX_CODE) &&
  (payload.tvLanguage === 'en' || payload.tvLanguage === 'ru') &&
  PHASES.some((phase) => phase === payload.phase) &&
  isTextOrNull(payload.roundName) &&
  Number.isFinite(payload.roundNumber) &&
  Number.isFinite(payload.roundCount) &&
  isTextOrNull(payload.chooser) &&
  isListOf(
    payload.seats,
    MAX_LIST,
    ({ id, name, score, color }) =>
      isText(id) &&
      isText(name) &&
      Number.isFinite(score) &&
      Number.isInteger(color)
  ) &&
  isListOf(
    payload.board,
    MAX_BOARD_SIDE,
    ({ theme, cells }) =>
      isText(theme) &&
      isListOf(cells, MAX_BOARD_SIDE, ({ price }) => Number.isFinite(price))
  ) &&
  isQuestion(payload.question);
