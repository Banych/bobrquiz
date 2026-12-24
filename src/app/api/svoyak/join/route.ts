import { NextResponse } from 'next/server';
import { JoinRequestSchema } from '@application/dtos/svoyak.dto';
import { getServices } from '@application/services/factories';
import { sendRefresh } from '../broadcast';
import { svoyakErrorResponse } from '../error-response';
import { limitPerIp, readBody } from '../request';

/** Everybody at the party shares one address. */
const JOINS_PER_IP = 60;

export async function POST(request: Request) {
  try {
    limitPerIp(request, 'svoyak-join', JOINS_PER_IP);
    const { joinCode, name } = await readBody(request, JoinRequestSchema);
    const joined = await getServices().svoyakService.join(joinCode, name);
    await sendRefresh(joined.gameId);
    return NextResponse.json(joined);
  } catch (error) {
    return svoyakErrorResponse(error);
  }
}
