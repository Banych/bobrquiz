import { NextResponse } from 'next/server';
import { z } from 'zod';
import { CreateTestGameRequestSchema } from '@application/dtos/svoyak.dto';
import { CreateGameRequestSchema } from '@application/dtos/svoyak-pack.dto';
import { getServices } from '@application/services/factories';
import { svoyakErrorResponse } from '../error-response';
import { readBody, requireUser } from '../request';

const RequestSchema = z.union([
  CreateGameRequestSchema,
  CreateTestGameRequestSchema,
]);

export async function POST(request: Request) {
  try {
    const userId = await requireUser();
    const input = await readBody(request, RequestSchema);
    const { svoyakService } = getServices();
    const { tvLanguage } = input;
    return NextResponse.json(
      'packId' in input
        ? await svoyakService.createGame(userId, input.packId, tvLanguage)
        : await svoyakService.createTestGame(userId, tvLanguage)
    );
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
