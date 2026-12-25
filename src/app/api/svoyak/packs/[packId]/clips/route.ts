import { NextResponse } from 'next/server';
import { ReserveClipRequestSchema } from '@application/dtos/svoyak-clip.dto';
import { getServices } from '@application/services/factories';
import { svoyakErrorResponse } from '../../../error-response';
import {
  limitPerKey,
  readBody,
  requireHost,
  requireIds,
} from '../../../request';

const UPLOADS_PER_HOST = 30;

type RouteContext = { params: Promise<{ packId: string }> };

/** Answers the address that the browser sends the file to. */
export async function POST(request: Request, { params }: RouteContext) {
  try {
    const { packId } = await params;
    const userId = await requireHost();
    requireIds(packId);
    limitPerKey(`svoyak-clip:${userId}`, UPLOADS_PER_HOST);
    const { svoyakPackService, svoyakClipService } = getServices();
    // Before the body: another host learns nothing from a 400
    await svoyakPackService.get(userId, packId);
    const input = await readBody(request, ReserveClipRequestSchema);
    return NextResponse.json(
      await svoyakClipService.reserve(userId, packId, input)
    );
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
