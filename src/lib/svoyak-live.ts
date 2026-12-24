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

const isListOf = (value: unknown, check: (item: Fields) => boolean): boolean =>
  Array.isArray(value) && value.every((item) => isObject(item) && check(item));

const isQuestion = (value: unknown): boolean =>
  value === null ||
  (isObject(value) &&
    typeof value.theme === 'string' &&
    typeof value.price === 'number' &&
    Array.isArray(value.mayPress) &&
    (value.winner === null ||
      (isObject(value.winner) && typeof value.winner.seatId === 'string')));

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
  typeof payload.joinCode === 'string' &&
  (payload.tvLanguage === 'en' || payload.tvLanguage === 'ru') &&
  PHASES.some((phase) => phase === payload.phase) &&
  isListOf(
    payload.seats,
    ({ id, name, score }) =>
      typeof id === 'string' &&
      typeof name === 'string' &&
      typeof score === 'number'
  ) &&
  isListOf(
    payload.board,
    ({ theme, cells }) =>
      typeof theme === 'string' &&
      isListOf(cells, ({ price }) => typeof price === 'number')
  ) &&
  isQuestion(payload.question);
