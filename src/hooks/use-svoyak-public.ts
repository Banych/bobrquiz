'use client';

import {
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { PublicView } from '@application/dtos/svoyak.dto';
import { useSvoyakChannel } from '@hooks/use-svoyak-channel';
import { gamePath, svoyakRequest } from '@lib/svoyak-api';
import { showNewer } from '@lib/svoyak-live';

/** While a question is open, a phone that missed the broadcast waits this long. */
const QUESTION_POLL_MS = 1000;
const POLL_MS = 3000;

export const svoyakPublicKey = (gameId: string) =>
  ['svoyak', gameId, 'public'] as const;

/** Whether this phone's seat is still its own. */
export const svoyakSeatKey = (gameId: string) =>
  ['svoyak', gameId, 'seat'] as const;

/** A `state` broadcast: shows it unless the screen is as new already. */
export async function applyState(
  client: QueryClient,
  view: PublicView
): Promise<void> {
  await showNewer<PublicView>(
    client,
    svoyakPublicKey(view.gameId),
    view.version,
    ({ version }) => version,
    () => view
  );
}

/** What the phones see. After a failed poll it keeps the last state. */
export function useSvoyakPublic(gameId: string): UseQueryResult<PublicView> {
  const client = useQueryClient();
  useSvoyakChannel(gameId, {
    onState: (view) => void applyState(client, view),
    onRefresh: () => {
      void client.invalidateQueries({ queryKey: svoyakPublicKey(gameId) });
      // The seat may have moved to another phone
      void client.invalidateQueries({ queryKey: svoyakSeatKey(gameId) });
    },
  });
  return useQuery({
    queryKey: svoyakPublicKey(gameId),
    queryFn: ({ signal }) =>
      svoyakRequest<PublicView>(gamePath(gameId), { signal }),
    staleTime: 0,
    refetchInterval: ({ state }) =>
      state.data?.phase === 'question' ? QUESTION_POLL_MS : POLL_MS,
    // A phone that was locked must not wait for the next poll
    refetchOnWindowFocus: 'always',
    // The next poll is the retry, also without a network
    retry: false,
    networkMode: 'always',
  });
}
