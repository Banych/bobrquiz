import { NextResponse } from 'next/server';
import { getServices } from '@application/services/factories';
import { svoyakErrorResponse } from '../../../../error-response';
import { requireIds, seatToken } from '../../../../request';

type RouteContext = { params: Promise<{ gameId: string; seatId: string }> };

/** Tells a phone that was reloaded whether its stored seat still works. */
export async function GET(request: Request, { params }: RouteContext) {
  try {
    const { gameId, seatId } = await params;
    requireIds(gameId, seatId);
    const { id, name } = await getServices().svoyakService.assertSeat(
      gameId,
      seatId,
      seatToken(request)
    );
    return NextResponse.json({ seatId: id, name });
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
