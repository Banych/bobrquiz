import { NextResponse } from 'next/server';
import { toRemoteView } from '@application/mappers/svoyak-views';
import { getServices } from '@application/services/factories';
import { sendView } from '../../../broadcast';
import { svoyakErrorResponse } from '../../../error-response';
import { requireOwner } from '../../../request';

type RouteContext = { params: Promise<{ gameId: string }> };

/** For the host's remote: it holds the answers. */
export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const { gameId } = await params;
    await requireOwner(gameId);
    const { game, seats, presses, entries, settled } =
      await getServices().svoyakService.load(gameId);
    const clips = await getServices().svoyakClipService.ofRound(game);
    const view = toRemoteView(game, seats, presses, clips, entries);
    if (settled) await sendView(view.public);
    return NextResponse.json(view);
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
