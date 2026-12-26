import { describe, expect, it } from 'vitest';
import { fallingIn, leakSteps, seeOpening, shownPrice } from '@lib/svoyak-leak';
import { makeQuestion } from './svoyak-fixtures';

const leakOf = (ms: number, openMs: number) => ({ full: 500, ms, openMs });
const winner = { seatId: 'lena', reactionMs: 300 };

describe('fallingIn', () => {
  it('is the opening, only while a leaking price falls', () => {
    const leak = leakOf(0, 0);
    expect(fallingIn(makeQuestion({ openingId: 'o1', leak }))).toBe('o1');
    expect(fallingIn(makeQuestion({ leak }))).toBeNull();
    expect(fallingIn(makeQuestion({ openingId: 'o1' }))).toBeNull();
    const won = makeQuestion({ openingId: 'o1', leak, winner });
    expect(fallingIn(won)).toBeNull();
    expect(fallingIn(null)).toBeNull();
  });
});

describe('seeOpening', () => {
  it('counts from the first sight, however often it is read again', () => {
    const first = seeOpening(null, { id: 'o1', openMs: 0, now: 1000 });
    expect(first).toEqual({ id: 'o1', at: 1000 });
    // The server opened it 800 ms before this screen heard of it
    const again = seeOpening(first, { id: 'o1', openMs: 2800, now: 3000 });
    expect(again).toBe(first);
  });

  it("takes the server's time on a screen that was loaded late", () =>
    expect(seeOpening(null, { id: 'o1', openMs: 7000, now: 9000 }).at).toBe(
      2000
    ));

  it('starts anew at the next opening', () => {
    const first = { id: 'o1', at: 1000 };
    expect(seeOpening(first, { id: 'o2', openMs: 0, now: 8000 })).toEqual({
      id: 'o2',
      at: 8000,
    });
  });
});

describe('leakSteps', () => {
  it.each([
    [0, 1000, 0],
    [0, 5999, 0],
    [0, 6000, 1],
    [6000, 1000, 1],
    [6000, 5000, 2],
  ])('after %i ms before, at %i, is %i', (before, now, steps) =>
    expect(leakSteps({ id: 'o1', at: 1000 }, before, now)).toBe(steps)
  );
});

describe('shownPrice', () => {
  it('uses what the screen has counted, else what the server said', () => {
    const question = makeQuestion({
      openingId: 'o1',
      price: 400,
      leak: leakOf(6000, 5000),
    });
    expect(shownPrice(question, null)).toBe(300);
    expect(shownPrice(question, 1)).toBe(400);
    expect(shownPrice(question, 3)).toBe(200);
  });

  it('is the price of the rules when nothing falls', () => {
    const leak = leakOf(6000, 0);
    expect(shownPrice(makeQuestion({ price: 400, leak }), 4)).toBe(400);
    expect(shownPrice(makeQuestion({ price: 200 }), 4)).toBe(200);
  });
});
