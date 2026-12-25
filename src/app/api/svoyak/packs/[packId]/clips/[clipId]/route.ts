import { NextResponse } from 'next/server';
import { getServices } from '@application/services/factories';
import { svoyakErrorResponse } from '../../../../error-response';
import { requireHost, requireIds } from '../../../../request';

type RouteContext = { params: Promise<{ packId: string; clipId: string }> };

export async function DELETE(_request: Request, { params }: RouteContext) {
  try {
    const { packId, clipId } = await params;
    const userId = await requireHost();
    requireIds(packId, clipId);
    await getServices().svoyakClipService.remove(userId, packId, clipId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
