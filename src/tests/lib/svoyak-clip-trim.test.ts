import { describe, expect, it } from 'vitest';
import { readPack } from '@application/dtos/svoyak-pack.dto';
import {
  clock,
  lengthOf,
  withEnd,
  withStart,
  type ClipRef,
} from '@lib/svoyak-clip-trim';
import { makeCell, makePack } from '../domain/svoyak/fixtures';

const DURATION = 38.47;
const whole: ClipRef = { id: 'c' };

describe('withStart', () => {
  it.each([
    [12.04, { id: 'c', from: 12 }],
    [0.04, { id: 'c' }],
    [-3, { id: 'c' }],
    [99, { id: 'c', from: 38.3 }],
  ])('at %d s', (seconds, expected) => {
    expect(withStart(whole, seconds, DURATION)).toEqual(expected);
  });

  it('stays before the end, which it keeps', () => {
    const ref = { id: 'c', to: 20 };
    expect(withStart(ref, 25, DURATION)).toEqual({
      id: 'c',
      from: 19.9,
      to: 20,
    });
  });

  it('goes back to the whole file', () => {
    expect(withStart({ id: 'c', from: 5 }, 0, DURATION)).toEqual(whole);
  });

  it('stays at 0 in a file shorter than a tenth', () => {
    expect(withStart(whole, 0.05, 0.06)).toEqual(whole);
  });
});

describe('withEnd', () => {
  it.each([
    [20.26, { id: 'c', from: 5, to: 20.3 }],
    [2, { id: 'c', from: 5, to: 5.1 }],
    [38.4, { id: 'c', from: 5 }],
    [99, { id: 'c', from: 5 }],
  ])('at %d s', (seconds, expected) => {
    expect(withEnd({ id: 'c', from: 5 }, seconds, DURATION)).toEqual(expected);
  });

  it('takes any end when the file does not tell its length', () => {
    expect(withEnd(whole, 500, Infinity)).toEqual({ id: 'c', to: 500 });
  });
});

it('every tenth it gives is one that a pack may hold', () => {
  const pack = makePack();
  for (let tenth = 1; tenth < 380; tenth += 1) {
    const clip = withEnd(
      withStart(whole, tenth / 10, DURATION),
      tenth / 10 + 0.1,
      DURATION
    );
    pack.rounds[0].themes[0].cells[0] = makeCell(100, { clip });
    const { content } = readPack(JSON.stringify(pack));
    expect(content, JSON.stringify(clip)).not.toBeNull();
  }
});

it('the length is the last tenth inside the file', () => {
  expect(lengthOf(DURATION)).toBe(38.4);
  expect(lengthOf(Infinity)).toBe(86_400);
});

it.each([
  [0, '0:00'],
  [12.9, '0:12'],
  [72.4, '1:12'],
])('%d s is %s', (seconds, text) => expect(clock(seconds)).toBe(text));
