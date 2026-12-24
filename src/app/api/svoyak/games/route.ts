import { NextResponse } from 'next/server';
import { CreateTestGameRequestSchema } from '@application/dtos/svoyak.dto';
import { getServices } from '@application/services/factories';
import { svoyakErrorResponse } from '../error-response';
import { readBody, requireUser } from '../request';

export async function POST(request: Request) {
  try {
    const userId = await requireUser();
    const { tvLanguage } = await readBody(request, CreateTestGameRequestSchema);
    return NextResponse.json(
      await getServices().svoyakService.createTestGame(userId, tvLanguage)
    );
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
