import { NextResponse } from 'next/server';
import {
  MAX_SEATS,
  WriteAnswerRequestSchema,
} from '@application/dtos/svoyak.dto';
import { getServices } from '@application/services/factories';
import { svoyakErrorResponse } from '../../../../../error-response';
import {
  limitPerIp,
  limitPerKey,
  readBody,
  requireIds,
  seatLimitKey,
  seatToken,
} from '../../../../../request';

/** A phone saves while its player types: two a second, and some to spare. */
const REQUESTS_PER_SEAT = 150;
/** Everybody at the party shares one address: a full game must fit. */
const REQUESTS_PER_IP = MAX_SEATS * REQUESTS_PER_SEAT;

type RouteContext = { params: Promise<{ gameId: string; seatId: string }> };

/** The seat's token, once its ids and limits have passed. */
const requireSeatRequest = (
  request: Request,
  { gameId, seatId }: { gameId: string; seatId: string }
): string => {
  requireIds(gameId, seatId);
  const token = seatToken(request);
  limitPerKey(seatLimitKey('svoyak-answer', seatId, token), REQUESTS_PER_SEAT);
  // Second, as for a press: random tokens each have a limit of their own
  limitPerIp(request, 'svoyak-answer-ip', REQUESTS_PER_IP);
  return token;
};

/** For a phone that was loaded again: what its player has typed so far. */
export async function GET(request: Request, { params }: RouteContext) {
  try {
    const { gameId, seatId } = await params;
    const token = requireSeatRequest(request, { gameId, seatId });
    return NextResponse.json(
      await getServices().svoyakService.ownAnswer(gameId, seatId, token)
    );
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}

/** Saves the text of one phone; the screens find the new count by polling. */
export async function PUT(request: Request, { params }: RouteContext) {
  try {
    const { gameId, seatId } = await params;
    const token = requireSeatRequest(request, { gameId, seatId });
    const input = await readBody(request, WriteAnswerRequestSchema);
    return NextResponse.json(
      await getServices().svoyakService.writeAnswer({
        ...input,
        gameId,
        seatId,
        token,
      })
    );
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
