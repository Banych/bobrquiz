import { NextResponse } from 'next/server';
import { toPublicView } from '@application/mappers/svoyak-views';
import { getServices } from '@application/services/factories';
import { sendView } from '../../broadcast';
import { svoyakErrorResponse } from '../../error-response';
import { requireIds } from '../../request';

type RouteContext = { params: Promise<{ gameId: string }> };

/** For the phones: anyone may read what is broadcast anyway. */
export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const { gameId } = await params;
    requireIds(gameId);
    const { game, seats, settled } =
      await getServices().svoyakService.load(gameId);
    const view = toPublicView(game, seats);
    if (settled) await sendView(view);
    return NextResponse.json(view);
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
