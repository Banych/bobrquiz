import { describe, expect, it } from 'vitest';
import {
  idleClock,
  pressTime,
  afterPress,
  releasePress,
  seeOpening,
  touch,
} from '@lib/svoyak-buzzer-clock';

describe('the buzzer clock', () => {
  it('measures from the moment the opening is seen', () =>
    expect(touch(seeOpening(idleClock, 'o1', 1000), 1310).send).toEqual({
      openingId: 'o1',
      reactionMs: 310,
    }));

  it('an early touch blocks for 2 s and the clock keeps running', () => {
    const early = touch(idleClock, 1000);
    expect(early.send).toBeNull();
    const c = seeOpening(early.clock, 'o1', 1500);
    expect(touch(c, 2999).send).toBeNull();
    expect(touch(c, 3000).send).toEqual({ openingId: 'o1', reactionMs: 1500 });
  });

  it('a touch while blocked does not extend the block', () => {
    const again = touch(touch(idleClock, 1000).clock, 2000).clock;
    expect(again.blockedUntil).toBe(3000);
  });

  it('sends once per opening, and seeing it again does not restart the clock', () => {
    const c = seeOpening(seeOpening(idleClock, 'o1', 1000), 'o1', 1200);
    const first = touch(c, 1300);
    expect(first.send?.reactionMs).toBe(300);
    expect(touch(first.clock, 1400).send).toBeNull();
  });

  it('starts again for the next opening', () => {
    const first = touch(seeOpening(idleClock, 'o1', 1000), 1300).clock;
    expect(touch(seeOpening(first, 'o2', 5000), 5200).send).toEqual({
      openingId: 'o2',
      reactionMs: 200,
    });
  });

  it('a touch made before the opening was on the screen is early', () => {
    const { clock, send } = touch(seeOpening(idleClock, 'o1', 1000), 990);
    expect(send).toBeNull();
    expect(clock.blockedUntil).toBe(2990);
  });

  it('sends whole ms, and no more than the server accepts', () => {
    const c = seeOpening(idleClock, 'o1', 1000.4);
    expect(touch(c, 1310.2).send?.reactionMs).toBe(310);
    expect(touch(c, 5_000_000).send?.reactionMs).toBe(600_000);
  });

  it('a press that could not be sent may be made again, on the same clock', () => {
    const { clock } = touch(seeOpening(idleClock, 'o1', 1000), 1300);
    expect(touch(releasePress(clock, 'o1'), 4000).send?.reactionMs).toBe(3000);
  });

  it('a press refused as closed may be made again when Undo reopens it', () => {
    const { clock } = touch(seeOpening(idleClock, 'o1', 1000), 1300);
    // The host closed the question while the press was on its way
    const closed = afterPress(clock, 'o1', 'closed');
    const reopened = seeOpening(seeOpening(closed, null, 1400), 'o1', 5000);
    expect(touch(reopened, 5250).send).toEqual({
      openingId: 'o1',
      reactionMs: 250,
    });
  });

  it.each(['won', 'lost', 'late'] as const)(
    'a press that counted (%s) is not sent twice',
    (result) => {
      const { clock } = touch(seeOpening(idleClock, 'o1', 1000), 1300);
      expect(touch(afterPress(clock, 'o1', result), 1500).send).toBeNull();
    }
  );

  it('a late failure of an older press does not release the newer one', () => {
    const newer = touch(seeOpening(idleClock, 'o2', 1000), 1300).clock;
    expect(releasePress(newer, 'o1')).toBe(newer);
  });
});

describe('pressTime', () => {
  it("is the event's own time, so a busy phone loses nothing", () =>
    expect(pressTime(1000, 1080)).toBe(1000));

  it('is now when the event has a time from another clock', () => {
    expect(pressTime(1_766_000_000_000, 5000)).toBe(5000);
    expect(pressTime(0, 5000)).toBe(5000);
  });
});
