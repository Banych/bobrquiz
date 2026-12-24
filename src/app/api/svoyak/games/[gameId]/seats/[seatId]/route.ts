import { NextResponse } from 'next/server';
import { ChangeSeatRequestSchema } from '@application/dtos/svoyak.dto';
import { getServices } from '@application/services/factories';
import { sendRefresh } from '../../../../broadcast';
import { svoyakErrorResponse } from '../../../../error-response';
import { readBody, requireIds, requireOwner } from '../../../../request';

type RouteContext = { params: Promise<{ gameId: string; seatId: string }> };

/** The host renames a seat, or lets a new phone take it over. */
export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const { gameId, seatId } = await params;
    await requireOwner(gameId);
    requireIds(seatId);
    const change = await readBody(request, ChangeSeatRequestSchema);
    const { svoyakService } = getServices();
    if ('name' in change) {
      await svoyakService.renameSeat(gameId, seatId, change.name);
    } else {
      await svoyakService.setSeatMove(gameId, seatId, change.moveOpen);
    }
    await sendRefresh(gameId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
