import { NextResponse } from 'next/server';
import { getServices } from '@application/services/factories';
import { svoyakErrorResponse } from '../../../../../error-response';
import { requireHost, requireIds } from '../../../../../request';

type RouteContext = { params: Promise<{ packId: string; clipId: string }> };

/** The browser has sent the file. May be sent again. */
export async function POST(_request: Request, { params }: RouteContext) {
  try {
    const { packId, clipId } = await params;
    const userId = await requireHost();
    requireIds(packId, clipId);
    return NextResponse.json(
      await getServices().svoyakClipService.finish(userId, packId, clipId)
    );
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
