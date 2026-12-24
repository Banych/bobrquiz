import { afterEach, describe, expect, it, vi } from 'vitest';

const createGame = vi.hoisted(() => vi.fn());

vi.mock('@infrastructure/database/prisma/client', () => ({
  prisma: { $disconnect: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('@infrastructure/repositories/prisma-svoyak.repository', () => ({
  PrismaSvoyakRepository: vi.fn(function PrismaSvoyakRepository() {
    return { createGame };
  }),
}));

import { getServices, resetServices } from '@application/services/factories';

const createAs = (hostIds: string | undefined, userId: string) => {
  vi.stubEnv('SVOYAK_HOST_IDS', hostIds);
  resetServices({ force: true });
  createGame.mockResolvedValue({ id: 'game-1' });
  return getServices().svoyakService.createTestGame(userId, 'en');
};

describe('svoyakService wiring (factories)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('lets the users in SVOYAK_HOST_IDS create games', async () => {
    await expect(createAs('user-1, user-2', 'user-2')).resolves.toEqual({
      gameId: 'game-1',
    });
  });

  it.each([undefined, '', ' , '])(
    'lets nobody host when SVOYAK_HOST_IDS is %j',
    async (hostIds) => {
      await expect(createAs(hostIds, '')).rejects.toThrow('Not found');
      await expect(createAs(hostIds, 'user-1')).rejects.toThrow('Not found');
      expect(createGame).not.toHaveBeenCalled();
    }
  );
});
