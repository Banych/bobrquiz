import { describe, expect, it } from 'vitest';
import {
  clampReaction,
  isLate,
  pickWinner,
  windowLeft,
} from '@domain/svoyak/buzzer';

const p = (seatId: string, reactionMs: number, arrivedAt: number) => ({
  id: seatId,
  seatId,
  reactionMs,
  arrivedAt,
});

describe('pickWinner', () => {
  it('best reaction in the window beats the first arrival', () => {
    const presses = [
      p('misha', 430, 1000),
      p('lena', 580, 1170),
      p('anya', 310, 1250),
    ];
    expect(pickWinner(presses)?.seatId).toBe('anya');
  });

  it('a press after the window never wins', () => {
    const all = [p('misha', 430, 1000), p('oleg', 350, 1401)];
    expect(pickWinner(all)?.seatId).toBe('misha');
    expect(isLate(all[1], all, null)).toBe(true);
  });

  it('exactly 400 ms is in time', () => {
    const presses = [p('a', 430, 1000), p('b', 350, 1400)];
    expect(pickWinner(presses)?.seatId).toBe('b');
  });

  it('equal reactions: first to arrive', () => {
    const presses = [p('a', 300, 1100), p('b', 300, 1000)];
    expect(pickWinner(presses)?.seatId).toBe('b');
  });

  it('no presses, no winner', () => expect(pickWinner([])).toBeNull());
});

describe('isLate', () => {
  it('a press saved after the winner was fixed is late if it would have won', () => {
    const all = [p('misha', 430, 1000), p('anya', 310, 1300)];
    const winner = { seatId: 'misha', reactionMs: 430 };
    expect(isLate(all[1], all, winner)).toBe(true);
    expect(isLate(p('lena', 580, 1300), all, winner)).toBe(false);
  });

  it('with an equal reaction, only the earlier arrival would have won', () => {
    const all = [p('misha', 430, 1000), p('anya', 430, 990)];
    const winner = { seatId: 'misha', reactionMs: 430 };
    expect(isLate(all[1], all, winner)).toBe(true);
    expect(isLate(p('lena', 430, 1100), all, winner)).toBe(false);
  });

  it('the winner itself is never late', () => {
    const all = [p('misha', 430, 1000), p('anya', 310, 1500)];
    expect(isLate(all[1], all, { seatId: 'anya', reactionMs: 310 })).toBe(
      false
    );
  });
});

describe('clampReaction', () => {
  it('keeps a reaction between 80 ms and the time the buzzer was open', () =>
    expect([
      clampReaction(5, 900),
      clampReaction(5000, 900),
      clampReaction(300, 900),
      clampReaction(300, 20),
    ]).toEqual([80, 900, 300, 80]));

  it('gives whole milliseconds, which is what the column stores', () =>
    expect(clampReaction(312.6, 900)).toBe(313));
});

describe('windowLeft', () => {
  it('counts 450 ms from the first arrival, whatever the order', () => {
    const presses = [p('b', 300, 1200), p('a', 300, 1000)];
    expect(windowLeft(presses, 1100)).toBe(350);
    expect(windowLeft(presses, 1450)).toBe(0);
    expect(windowLeft(presses, 9000)).toBe(0);
  });

  it('is 0 without presses', () => expect(windowLeft([], 1000)).toBe(0));
});
