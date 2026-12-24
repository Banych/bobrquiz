import { NextResponse } from 'next/server';
import { ActRequestSchema } from '@application/dtos/svoyak.dto';
import { getServices } from '@application/services/factories';
import { sendNewestView } from '../../../broadcast';
import { svoyakErrorResponse } from '../../../error-response';
import { readBody, requireOwner } from '../../../request';

type RouteContext = { params: Promise<{ gameId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const { gameId } = await params;
    await requireOwner(gameId);
    const { from, action } = await readBody(request, ActRequestSchema);
    await getServices().svoyakService.act(gameId, from, action);
    await sendNewestView(gameId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
