import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SvoyakError } from '@application/dtos/svoyak.dto';

/** A refusal by a route itself, before the service is asked. */
export class RouteRefusal extends Error {
  constructor(
    readonly code: 'signedOut' | 'rateLimited',
    message: string
  ) {
    super(message);
    this.name = 'RouteRefusal';
  }
}

const STATUS: Partial<
  Record<SvoyakError['code'] | RouteRefusal['code'], number>
> = {
  notFound: 404,
  stale: 409,
  signedOut: 401,
  rateLimited: 429,
};

const answer = (code: string, error: string, status: number) =>
  NextResponse.json({ code, error }, { status });

/**
 * The one way this mode answers an error: `{ code, error }`. Screens show a
 * text chosen by `code`; `error` is for developers.
 */
export const svoyakErrorResponse = (error: unknown): NextResponse => {
  if (error instanceof SvoyakError || error instanceof RouteRefusal) {
    return answer(error.code, error.message, STATUS[error.code] ?? 400);
  }
  if (error instanceof z.ZodError) {
    return answer('badInput', z.prettifyError(error), 400);
  }
  console.error('[svoyak] request failed', error);
  return answer('unknown', 'Something went wrong', 500);
};
