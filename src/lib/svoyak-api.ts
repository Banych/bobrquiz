import type { PressResult } from '@application/dtos/svoyak.dto';
import type { StoredSeat } from './svoyak-seat-store';

/** `code` chooses the text; `status` is 0 when no answer came. */
export class SvoyakRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string
  ) {
    super(`${status} ${code}`);
    this.name = 'SvoyakRequestError';
  }
}

export const requestCode = (error: unknown): string =>
  error instanceof SvoyakRequestError ? error.code : 'unknown';

/** The server no longer knows what was asked for. */
export const isMissing = (error: unknown): boolean =>
  error instanceof SvoyakRequestError && error.status === 404;

export const gamePath = (gameId: string, rest = ''): string =>
  `/api/svoyak/games/${encodeURIComponent(gameId)}${rest}`;

export const seatPath = (gameId: string, seatId: string): string =>
  gamePath(gameId, `/seat/${encodeURIComponent(seatId)}`);

export const seatHeader = ({ token }: StoredSeat) => ({
  'x-seat-token': token,
});

/** On bad Wi-Fi a request can hang, and nothing else is sent until it ends. */
const REQUEST_TIMEOUT_MS = 8000;

export async function svoyakRequest<T>(
  path: string,
  { signal, ...init }: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<T> {
  // By hand: older phones lack `AbortSignal.any`
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeoutMs);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);

  let response: Response;
  let body: unknown;
  try {
    response = await fetch(path, { ...init, signal: controller.signal });
    body = await response.json().catch((error: unknown) => {
      if (controller.signal.aborted) throw error;
      return null;
    });
  } catch {
    throw new SvoyakRequestError(0, 'noConnection');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
  if (response.ok) return body as T;
  const { code } = (body ?? {}) as { code?: unknown };
  throw new SvoyakRequestError(
    response.status,
    typeof code === 'string' ? code : 'unknown'
  );
}

export const packPath = (packId: string): string =>
  `/api/svoyak/packs/${encodeURIComponent(packId)}`;

export const sendSvoyak = <T>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
  timeoutMs?: number
): Promise<T> =>
  svoyakRequest<T>(
    path,
    {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    },
    timeoutMs
  );

export const postSvoyak = <T>(
  path: string,
  body: unknown,
  headers?: Record<string, string>,
  timeoutMs?: number
): Promise<T> => sendSvoyak<T>('POST', path, body, headers, timeoutMs);

/** What was typed or pasted, as one line without control characters. */
export const cleanLine = (text: string): string =>
  text.replace(/\p{Cc}+/gu, ' ').trim();

/** A join code as the server stores it. */
export const cleanCode = (code: string): string =>
  code.replace(/[\s\p{Cc}]+/gu, '').toUpperCase();

export type Joined = { gameId: string } & StoredSeat;

export const joinGame = (joinCode: string, name: string): Promise<Joined> =>
  postSvoyak<Joined>('/api/svoyak/join', {
    joinCode: cleanCode(joinCode),
    name: cleanLine(name),
  });

/** The first is short: the others' presses count for 400 ms only. */
const RETRY_AFTER_MS = [150, 600];
/** Longer than the server needs to name a winner. */
const PRESS_TIMEOUT_MS = 5000;

/** No answer, a failing server, or a press that is stored but not decided. */
const mayWorkLater = (error: unknown): boolean =>
  error instanceof SvoyakRequestError &&
  (error.status === 0 || error.status >= 500 || error.code === 'busy');

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Up to three times. Only for what may safely arrive twice. */
async function withRetries<T>(
  request: () => Promise<T>,
  wait: (ms: number) => Promise<void>
): Promise<T> {
  for (let retry = 0; ; retry += 1) {
    try {
      return await request();
    } catch (error) {
      if (retry === RETRY_AFTER_MS.length || !mayWorkLater(error)) throw error;
      await wait(RETRY_AFTER_MS[retry]);
    }
  }
}

/**
 * From the TV: opens the buzzer. It names the start it is about, so a repeat or
 * a late one changes nothing.
 */
export const reportClipStarted = (
  gameId: string,
  from: number,
  startId: string,
  wait: (ms: number) => Promise<void> = sleep
): Promise<unknown> =>
  withRetries(
    () =>
      postSvoyak(gamePath(gameId, '/actions'), {
        from,
        action: { type: 'clipStarted', startId },
      }),
    wait
  );

/**
 * Sends one touch, up to three times. The server keeps the first press of a
 * seat for an opening, so a repeat cannot count twice.
 */
export function sendPress(
  {
    gameId,
    seat,
    openingId,
    reactionMs,
  }: {
    gameId: string;
    seat: StoredSeat;
    openingId: string | null;
    reactionMs: number;
  },
  wait: (ms: number) => Promise<void> = sleep
): Promise<PressResult> {
  return withRetries(
    () =>
      postSvoyak<PressResult>(
        gamePath(gameId, '/press'),
        { seatId: seat.seatId, openingId, reactionMs },
        seatHeader(seat),
        PRESS_TIMEOUT_MS
      ),
    wait
  );
}
