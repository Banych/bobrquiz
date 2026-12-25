import { describe, expect, it } from 'vitest';
import type { OpenClip } from '@application/dtos/svoyak.dto';
import { clipToPause, shouldPlay, stillWaits } from '@lib/svoyak-tv-clip';

const clipOf = (over: Partial<OpenClip> = {}): OpenClip => ({
  startId: 's1',
  playing: true,
  file: { kind: 'sound', url: 'https://files/a.mp3' },
  ...over,
});

describe('shouldPlay', () => {
  const clip = { playing: true, isHeld: false, isOver: false, isAgain: false };

  it('plays unless the host paused it or somebody answers', () => {
    expect(shouldPlay(clip)).toBe(true);
    expect(shouldPlay({ ...clip, playing: false })).toBe(false);
    expect(shouldPlay({ ...clip, isHeld: true })).toBe(false);
  });

  it('is not played again after a wrong answer, once it was over', () => {
    expect(shouldPlay({ ...clip, isOver: true })).toBe(false);
  });

  it('plays again after the end when the host taps Play', () => {
    expect(shouldPlay({ ...clip, isOver: true, isAgain: true })).toBe(true);
  });
});

describe('a clip that was open when the TV was loaded', () => {
  it('is paused, when it can play', () => {
    expect(clipToPause(clipOf())).toBe('s1');
    expect(clipToPause(null)).toBeNull();
    expect(clipToPause(clipOf({ playing: false }))).toBeNull();
    expect(clipToPause(clipOf({ file: null }))).toBeNull();
    const file = { kind: 'image' as const, url: 'https://files/a.png' };
    expect(clipToPause(clipOf({ file }))).toBeNull();
  });

  it('waits until the server has paused it, or another start', () => {
    expect(stillWaits('s1', clipOf())).toBe(true);
    expect(stillWaits('s1', clipOf({ playing: false }))).toBe(false);
    expect(stillWaits('s1', clipOf({ startId: 's2' }))).toBe(false);
    expect(stillWaits('s1', null)).toBe(false);
  });
});
