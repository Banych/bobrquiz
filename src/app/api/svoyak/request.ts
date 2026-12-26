import { createHash } from 'node:crypto';
import type { z } from 'zod';
import { IdSchema, SvoyakError } from '@application/dtos/svoyak.dto';
import { getServices } from '@application/services/factories';
import { getCurrentUserId } from '@infrastructure/auth/get-current-user';
import { checkRateLimit, enforceRateLimit } from '@lib/rate-limit';
import { RouteRefusal } from './error-response';

const MINUTE_MS = 60_000;

const requireAllowed = ({ allowed }: { allowed: boolean }): void => {
  if (!allowed) {
    throw new RouteRefusal('rateLimited', 'Too many requests, slow down');
  }
};

/** At most `limit` requests a minute from one address. */
export const limitPerIp = (
  request: Request,
  routeName: string,
  limit: number
): void =>
  requireAllowed(
    enforceRateLimit(request, routeName, { limit, windowMs: MINUTE_MS })
  );

/** At most `limit` requests a minute with the same key. */
export const limitPerKey = (key: string, limit: number): void =>
  requireAllowed(checkRateLimit(key, { limit, windowMs: MINUTE_MS }));

export const requireUser = async (): Promise<string> => {
  const userId = await getCurrentUserId();
  if (!userId) throw new RouteRefusal('signedOut', 'Sign in first');
  return userId;
};

/** A signed-in user who may host this mode. Call it before reading the body. */
export const requireHost = async (): Promise<string> => {
  const userId = await requireUser();
  if (!getServices().svoyakService.mayHost(userId)) {
    throw new SvoyakError('notFound', 'Not found');
  }
  return userId;
};

/**
 * Ids from the address. One that cannot exist, such as one with a NUL, is not
 * found: the database would fail on it.
 */
export const requireIds = (...ids: string[]): void => {
  if (!ids.every((id) => IdSchema.safeParse(id).success)) {
    throw new SvoyakError('notFound', 'Not found');
  }
};

/** Call it before reading the body: another host learns nothing from a 400. */
export const requireOwner = async (gameId: string): Promise<void> => {
  const userId = await requireUser();
  requireIds(gameId);
  await getServices().svoyakService.assertOwner(gameId, userId);
};

/** A body that is not JSON fails the schema, like any other bad input. */
export const readBody = async <T>(
  request: Request,
  schema: z.ZodType<T>
): Promise<T> => schema.parse(await request.json().catch(() => undefined));

/** Empty when missing, which no seat accepts. */
export const seatToken = (request: Request): string =>
  request.headers.get('x-seat-token') ?? '';

/**
 * For a limit of one seat. Holds the token sent, so a wrong one uses up nothing
 * of the seat's own.
 */
export const seatLimitKey = (
  routeName: string,
  seatId: string,
  token: string
): string =>
  `${routeName}:${seatId}:${createHash('sha256').update(token).digest('hex')}`;
