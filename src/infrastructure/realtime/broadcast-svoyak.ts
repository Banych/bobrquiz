import type { PublicView } from '@application/dtos/svoyak.dto';
import { getSupabaseServerClient } from './supabase-server-client';

const SEND_TIMEOUT_MS = 2000;

/**
 * Sends over HTTP, so the server opens no socket. A failure is only logged:
 * the database is the truth, and clients poll it.
 */
const send = async (
  gameId: string,
  event: string,
  payload: object
): Promise<void> => {
  const client = getSupabaseServerClient();
  if (!client) return;

  try {
    const channel = client.channel(`svoyak:${gameId}`);
    try {
      const sent = await channel.httpSend(event, payload, {
        timeout: SEND_TIMEOUT_MS,
      });
      if (!sent.success) throw new Error(sent.error);
    } finally {
      await client.removeChannel(channel);
    }
  } catch (error) {
    console.error(`[svoyak] broadcast '${event}' failed`, error);
  }
};

/** The new state for everybody in the game. */
export const broadcastSvoyakState = (view: PublicView): Promise<void> =>
  send(view.gameId, 'state', view);

/** Asks every screen to read its own view again. */
export const broadcastSvoyakRefresh = (gameId: string): Promise<void> =>
  send(gameId, 'refresh', { gameId });
