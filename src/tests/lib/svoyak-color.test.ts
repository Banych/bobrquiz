import { describe, expect, it } from 'vitest';
import { SEAT_COLORS, seatColor } from '@lib/svoyak-color';

describe('seatColor', () => {
  it('gives the first 12 players a colour each', () => {
    const colors = SEAT_COLORS.map((_, index) => seatColor(index));
    expect(new Set(colors).size).toBe(12);
  });

  it('starts again after the twelfth', () => {
    expect(seatColor(12)).toBe(seatColor(0));
    expect(seatColor(29)).toBe(seatColor(5));
  });

  it('has a colour for a broken number too', () => {
    expect(seatColor(-1)).toBe(SEAT_COLORS[0]);
  });
});
