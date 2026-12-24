import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { MAX_SEATS, PressRequestSchema } from '@application/dtos/svoyak.dto';
import { getServices } from '@application/services/factories';
import { sendNewestView, sendRefresh } from '../../../broadcast';
import { svoyakErrorResponse } from '../../../error-response';
import {
  limitPerIp,
  limitPerKey,
  readBody,
  requireIds,
  seatToken,
} from '../../../request';

/** Seconds. A press waits for the others, normally less than one. */
export const maxDuration = 10;

const PRESSES_PER_SEAT = 60;
/** Everybody at the party shares one address: a full game must fit. */
const PRESSES_PER_IP = MAX_SEATS * PRESSES_PER_SEAT;

type RouteContext = { params: Promise<{ gameId: string }> };

/** Holds the token sent, so a wrong one uses up nobody else's presses. */
const seatKey = (seatId: string, token: string): string =>
  `svoyak-press:${seatId}:${createHash('sha256').update(token).digest('hex')}`;

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const { gameId } = await params;
    requireIds(gameId);
    const input = await readBody(request, PressRequestSchema);
    const token = seatToken(request);
    limitPerKey(seatKey(input.seatId, token), PRESSES_PER_SEAT);
    // Second, so what a seat's own limit refused takes nothing from the others.
    // It stops random tokens, which each have a limit of their own
    limitPerIp(request, 'svoyak-press-ip', PRESSES_PER_IP);

    const pressed = await getServices().svoyakService.press({
      ...input,
      gameId,
      token,
      onSaved: () => sendNewestView(gameId),
      onTested: () => sendRefresh(gameId),
    });
    return NextResponse.json(pressed);
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
