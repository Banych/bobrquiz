import { NextResponse } from 'next/server';
import { SavePackRequestSchema } from '@application/dtos/svoyak-pack.dto';
import { getServices } from '@application/services/factories';
import { svoyakErrorResponse } from '../../error-response';
import { readBody, requireHost, requireIds } from '../../request';

type RouteContext = { params: Promise<{ packId: string }> };

export async function PUT(request: Request, { params }: RouteContext) {
  try {
    const { packId } = await params;
    const userId = await requireHost();
    requireIds(packId);
    const { svoyakPackService } = getServices();
    // Before the body: another host learns nothing from a 400
    await svoyakPackService.get(userId, packId);
    const { json } = await readBody(request, SavePackRequestSchema);
    await svoyakPackService.replace(userId, packId, json);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  try {
    const { packId } = await params;
    const userId = await requireHost();
    requireIds(packId);
    await getServices().svoyakPackService.remove(userId, packId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
