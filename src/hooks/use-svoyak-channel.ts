'use client';

import { useEffect, useEffectEvent } from 'react';
import type { PublicView } from '@application/dtos/svoyak.dto';
import { useRealtimeClient } from '@hooks/use-realtime-client';
import { isViewOf } from '@lib/svoyak-live';

/**
 * Listens to a game's channel while the component is mounted. A new handler on
 * a re-render is used at once and does not subscribe again.
 */
export function useSvoyakChannel(
  gameId: string,
  handlers: {
    onState: (view: PublicView) => void;
    /** Something changed that the state does not hold, such as a new seat. */
    onRefresh: () => void;
  }
): void {
  const realtimeClient = useRealtimeClient();
  const onState = useEffectEvent((payload: unknown) => {
    if (isViewOf(gameId, payload)) handlers.onState(payload);
  });
  const onRefresh = useEffectEvent(() => handlers.onRefresh());

  useEffect(() => {
    const channel = `svoyak:${gameId}`;
    const stop = [
      realtimeClient.subscribe(channel, 'state', (payload) => onState(payload)),
      realtimeClient.subscribe(channel, 'refresh', () => onRefresh()),
    ];
    return () => stop.forEach((unsubscribe) => unsubscribe());
  }, [gameId, realtimeClient]);
}
