import type { PublicView } from '@application/dtos/svoyak.dto';
import { toPublicView } from '@application/mappers/svoyak-views';
import { getServices } from '@application/services/factories';
import {
  broadcastSvoyakRefresh,
  broadcastSvoyakState,
} from '@infrastructure/realtime/broadcast-svoyak';

/** The change is saved by now, and polling shows it: a failure is only logged. */
const bestEffort = async (send: () => Promise<void>): Promise<void> => {
  try {
    await send();
  } catch (error) {
    console.error('[svoyak] telling the screens failed', error);
  }
};

export const sendView = (view: PublicView): Promise<void> =>
  bestEffort(() => broadcastSvoyakState(view));

/** Reads the newest state and sends it, after a change. */
export const sendNewestView = (gameId: string): Promise<void> =>
  bestEffort(async () => {
    const { game, seats } = await getServices().svoyakService.load(gameId);
    await broadcastSvoyakState(toPublicView(game, seats));
  });

export const sendRefresh = (gameId: string): Promise<void> =>
  bestEffort(() => broadcastSvoyakRefresh(gameId));
