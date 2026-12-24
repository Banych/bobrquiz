import { describe, expect, it } from 'vitest';
import { randomCell, rankSeats, scoreText } from '@lib/svoyak-board';
import { makeView } from './svoyak-fixtures';

const seat = (id: string, score: number) => ({
  id,
  name: id,
  score,
  tested: true,
});

describe('rankSeats', () => {
  it('puts the best first; equal scores share a place, in join order', () =>
    expect(
      rankSeats([
        seat('a', -100),
        seat('b', 300),
        seat('c', 0),
        seat('d', 300),
      ]).map(({ id, place }) => [id, place])
    ).toEqual([
      ['b', 1],
      ['d', 1],
      ['c', 3],
      ['a', 4],
    ]));

  it('does not reorder the seats it was given', () => {
    const seats = [seat('a', 0), seat('b', 300)];
    rankSeats(seats);
    expect(seats.map(({ id }) => id)).toEqual(['a', 'b']);
  });
});

describe('randomCell', () => {
  const { board } = makeView();

  it('picks among the unused cells only', () => {
    expect(randomCell(board, () => 0)).toEqual({ theme: 0, cell: 1 });
    expect(randomCell(board, () => 0.999)).toEqual({ theme: 1, cell: 0 });
  });

  it('finds nothing on a played board', () =>
    expect(
      randomCell([{ theme: 'x', cells: [{ price: 100, used: true }] }])
    ).toBeNull());
});

describe('scoreText', () => {
  it('writes a real minus sign', () => {
    expect(scoreText(-300)).toBe('−300');
    expect(scoreText(0)).toBe('0');
    expect(scoreText(200)).toBe('200');
  });
});
