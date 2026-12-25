import { describe, expect, it } from 'vitest';
import {
  fitText,
  messageSize,
  priceSize,
  stripColumns,
  stripRows,
} from '@lib/svoyak-tv-size';

const vwOf = (size: string): number => Number(/, ([\d.]+)vw/.exec(size)?.[1]);
const boardOf = (rows: number, columns: number, price: number) =>
  Array.from({ length: rows }, () => ({
    cells: Array.from({ length: columns }, () => ({ price })),
  }));

describe('fitText', () => {
  it('shrinks with the length and keeps the largest size', () => {
    expect(fitText('Миша', 27, 76)).toMatch(/^min\(27vmin, /);
    expect(vwOf(fitText('Миша', 27, 76))).toBeCloseTo(27.94);
    expect(vwOf(fitText('М'.repeat(40), 27, 76))).toBeCloseTo(2.79);
  });

  it('counts an emoji once and survives an empty text', () => {
    expect(fitText('🦫', 8, 20)).toBe(fitText('a', 8, 20));
    expect(vwOf(fitText('', 8, 20))).toBeGreaterThan(0);
  });
});

describe('priceSize', () => {
  it('is large on the usual board and smaller on a crowded one', () => {
    expect(priceSize(boardOf(6, 5, 500), 5)).toMatch(/^min\(7vmin/);
    expect(priceSize(boardOf(8, 5, 500), 5)).toMatch(/^min\(5vmin/);
    expect(priceSize(boardOf(6, 8, 500), 8)).toMatch(/^min\(5vmin/);
  });

  it('fits the longest price of 8 columns in its key', () => {
    const size = vwOf(priceSize(boardOf(8, 8, 100_000), 8));
    expect(size * 6 * 0.68).toBeLessThan(51 / 8);
    expect(size).toBeGreaterThan(0.5);
  });

  it('survives a board without cells', () => {
    expect(priceSize([{ cells: [] }], 1)).toContain('vmin');
  });
});

describe('stripColumns', () => {
  it.each([
    [0, 1],
    [1, 1],
    [12, 12],
    [13, 7],
    [24, 12],
    [25, 9],
    [30, 10],
  ])('puts %i players in %i columns', (seats, columns) => {
    expect(stripColumns(seats)).toBe(columns);
  });
});

describe('messageSize', () => {
  it('stays readable with a name of 40 letters and no space', () =>
    expect(messageSize('М'.repeat(40))).toMatch(/^max\(1\.5rem, /));

  it('follows the longest word, not the whole message', () => {
    expect(messageSize('Лена was first')).toBe(messageSize('first'));
    expect(vwOf(messageSize('Константинопольская was first'))).toBeCloseTo(
      6.81
    );
  });
});

describe('stripRows', () => {
  it.each([
    [0, 1],
    [12, 1],
    [13, 2],
    [24, 2],
    [25, 3],
    [30, 3],
  ])('puts %i players in %i rows', (seats, rows) =>
    expect(stripRows(seats)).toBe(rows)
  );
});
