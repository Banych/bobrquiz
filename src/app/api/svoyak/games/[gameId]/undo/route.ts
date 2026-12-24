import { NextResponse } from 'next/server';
import { UndoRequestSchema } from '@application/dtos/svoyak.dto';
import { getServices } from '@application/services/factories';
import { sendNewestView } from '../../../broadcast';
import { svoyakErrorResponse } from '../../../error-response';
import { readBody, requireOwner } from '../../../request';

type RouteContext = { params: Promise<{ gameId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const { gameId } = await params;
    await requireOwner(gameId);
    const { from } = await readBody(request, UndoRequestSchema);
    await getServices().svoyakService.undo(gameId, from);
    await sendNewestView(gameId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
