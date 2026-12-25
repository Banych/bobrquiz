import { afterEach, describe, expect, it, vi } from 'vitest';
import { circleAt, insetTo, playMotion } from '@lib/svoyak-motion';

const screen = { left: 10, top: 20, right: 1010, bottom: 620 };
const key = { left: 110, top: 70, right: 210, bottom: 120 };

afterEach(() => vi.unstubAllGlobals());

describe('the shapes of the motion', () => {
  it('starts a question at its key', () => {
    expect(insetTo(screen, key)).toBe(
      'inset(50px 800px 500px 100px round 14px)'
    );
  });

  it('starts the flood at the top middle of the player', () => {
    expect(circleAt(screen, key, 0)).toBe('circle(0% at 150px 50px)');
  });
});

describe('playMotion', () => {
  it('touches nothing with reduced motion', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    const root = new Proxy({} as HTMLElement, {
      get: () => {
        throw new Error('touched');
      },
    });
    const end = playMotion(root, { kind: 'press', seatId: 'lena' });
    expect(() => end()).not.toThrow();
  });
});
