import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Moment } from '@lib/svoyak-moment';

const pitches: number[] = [];
const resume = vi.fn(() => Promise.resolve());

class FakeAudioContext {
  state = 'suspended';
  currentTime = 0;
  destination = {};
  resume = resume;
  createGain() {
    const gain = {
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    };
    return { gain, connect: vi.fn() };
  }
  createOscillator() {
    const frequency = { value: 0 };
    return {
      type: '',
      frequency,
      connect: (next: unknown) => next,
      start: () => pitches.push(frequency.value),
      stop: vi.fn(),
    };
  }
}

const load = () => import('@lib/svoyak-sound');

beforeEach(() => {
  vi.resetModules();
  pitches.length = 0;
  resume.mockReset();
  resume.mockResolvedValue(undefined);
  vi.stubGlobal('AudioContext', FakeAudioContext);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('svoyak sounds', () => {
  it('are silent before the click that starts them', async () => {
    const { playSound } = await load();
    await playSound('press');
    expect(pitches).toEqual([]);
  });

  it('play the test sound, then others in the same context', async () => {
    const { startSound, playSound } = await load();
    await startSound();
    expect(pitches).toEqual([330, 660, 440, 880]);
    pitches.length = 0;
    await playSound('press');
    expect(pitches).toEqual([495, 990]);
    expect(resume).toHaveBeenCalledTimes(2);
  });

  it('never fail the screen', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    resume.mockRejectedValue(new Error('not allowed'));
    const { startSound } = await load();
    await expect(startSound()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
  });

  it('are dropped when the browser held them back for long', async () => {
    const { startSound, playSound } = await load();
    await startSound();
    pitches.length = 0;
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    resume.mockImplementation(() => {
      now.mockReturnValue(5000);
      return Promise.resolve();
    });
    await playSound('press');
    expect(pitches).toEqual([]);
  });

  it('belong to the moments that are heard', async () => {
    const { soundOf } = await load();
    const press: Moment = { kind: 'press', seatId: 'lena' };
    expect(soundOf(press)).toBe('press');
    expect(soundOf({ kind: 'buzzer' })).toBe('open');
    expect(soundOf({ kind: 'roundEnd' })).toBe('end');
    expect(soundOf({ kind: 'special', cell: null })).toBe('special');
    const gift = { kind: 'gift', seatId: 'lena', from: 100 } as const;
    expect(soundOf({ ...gift, to: 300 })).toBe('right');
    expect(soundOf({ ...gift, to: 0 })).toBe('wrong');
    expect(soundOf({ kind: 'reveal' })).toBeNull();
    expect(soundOf({ kind: 'join', seatIds: [] })).toBeNull();
  });
});
