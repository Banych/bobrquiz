import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicView } from '@application/dtos/svoyak.dto';
import {
  broadcastSvoyakRefresh,
  broadcastSvoyakState,
} from '@infrastructure/realtime/broadcast-svoyak';

const { getClient, httpSend, channel, removeChannel } = vi.hoisted(() => ({
  getClient: vi.fn(),
  httpSend: vi.fn(),
  channel: vi.fn(),
  removeChannel: vi.fn(),
}));

vi.mock('@infrastructure/realtime/supabase-server-client', () => ({
  getSupabaseServerClient: getClient,
}));

/** Has no `subscribe`: a broadcast that opens a socket would throw. */
const fakeChannel = { httpSend };

const view: PublicView = {
  gameId: 'g1',
  version: 1,
  joinCode: 'ABCD',
  tvLanguage: 'en',
  phase: 'lobby',
  roundName: 'Round 1',
  roundNumber: 1,
  roundCount: 1,
  noMinus: false,
  surprises: 0,
  board: [],
  seats: [],
  chooser: null,
  question: null,
};

let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  channel.mockReturnValue(fakeChannel);
  httpSend.mockResolvedValue({ success: true });
  removeChannel.mockResolvedValue('ok');
  getClient.mockReturnValue({ channel, removeChannel });
});

afterEach(() => {
  logged.mockRestore();
});

describe('svoyak broadcasts', () => {
  it('sends the public view over HTTP and lets the channel go', async () => {
    await broadcastSvoyakState(view);

    expect(channel).toHaveBeenCalledWith('svoyak:g1');
    expect(httpSend.mock.calls).toEqual([['state', view, { timeout: 2000 }]]);
    expect(removeChannel).toHaveBeenCalledWith(fakeChannel);
    expect(logged).not.toHaveBeenCalled();
  });

  it('sends a refresh with only the game id', async () => {
    await broadcastSvoyakRefresh('g1');

    expect(channel).toHaveBeenCalledWith('svoyak:g1');
    expect(httpSend.mock.calls).toEqual([
      ['refresh', { gameId: 'g1' }, { timeout: 2000 }],
    ]);
  });

  it('logs a rejected send, and still lets the channel go', async () => {
    const error = new Error('timed out');
    httpSend.mockRejectedValue(error);

    await expect(broadcastSvoyakState(view)).resolves.toBeUndefined();

    expect(logged).toHaveBeenCalledWith(expect.any(String), error);
    expect(removeChannel).toHaveBeenCalledWith(fakeChannel);
  });

  it('logs a send that reports a failure without rejecting', async () => {
    httpSend.mockResolvedValue({ success: false, status: 429, error: 'slow' });

    await broadcastSvoyakState(view);

    expect(logged).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ message: 'slow' })
    );
  });

  it('logs a channel that could not be let go', async () => {
    removeChannel.mockRejectedValue(new Error('closed'));

    await expect(broadcastSvoyakState(view)).resolves.toBeUndefined();

    expect(logged).toHaveBeenCalledTimes(1);
  });

  it('does nothing without a client', async () => {
    getClient.mockReturnValue(null);

    await broadcastSvoyakState(view);
    await broadcastSvoyakRefresh('g1');

    expect(channel).not.toHaveBeenCalled();
    expect(logged).not.toHaveBeenCalled();
  });
});
