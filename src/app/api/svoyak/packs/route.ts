import { NextResponse } from 'next/server';
import { SavePackRequestSchema } from '@application/dtos/svoyak-pack.dto';
import { getServices } from '@application/services/factories';
import { svoyakErrorResponse } from '../error-response';
import { readBody, requireHost } from '../request';

export async function POST(request: Request) {
  try {
    const userId = await requireHost();
    const { json } = await readBody(request, SavePackRequestSchema);
    return NextResponse.json(
      await getServices().svoyakPackService.create(userId, json)
    );
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
