import { describe, expect, it } from 'vitest';
import {
  failuresOf,
  reportOn,
  type Opening,
  type SentPress,
} from '../../../tests/load/svoyak-buzz-report';

const makePress = (overrides: Partial<SentPress> = {}): SentPress => ({
  seatId: 'anna',
  reactionMs: 300,
  sentAt: 1000,
  result: 'won',
  ...overrides,
});

/** Anna wins with 300 ms; Boris loses with 350 ms. */
const makeOpening = (overrides: Partial<Opening> = {}): Opening => ({
  id: 'o1',
  mayPress: ['anna', 'boris'],
  tooSlow: [],
  presses: [
    makePress(),
    makePress({
      seatId: 'boris',
      reactionMs: 350,
      sentAt: 1050,
      result: 'lost',
    }),
  ],
  winner: { seatId: 'anna', reactionMs: 300, receivedAt: 1800 },
  ...overrides,
});

const report = (...openings: Opening[]) => reportOn(openings, 400);
const script = { expected: 1, hostIsScript: true };

describe('reportOn', () => {
  it('measures from the first press sent to the winner on the TV', () => {
    const after = (ms: number) =>
      makeOpening({
        winner: { seatId: 'anna', reactionMs: 300, receivedAt: 1000 + ms },
      });
    const times = Array.from({ length: 20 }, (_, i) => after(100 * (20 - i)));

    expect(report(...times)).toMatchObject({
      openings: 20,
      winners: 20,
      medianMs: 1000,
      p95Ms: 1900,
      maxMs: 2000,
      sent: 40,
      lost: 0,
      wrongWinners: 0,
    });
  });

  it('has no times without a winner', () => {
    expect(report(makeOpening({ winner: null }))).toMatchObject({
      winners: 0,
      medianMs: null,
      p95Ms: null,
      maxMs: null,
    });
  });

  it.each([
    ['a losing press was faster', 'boris', 299, 'lost', 1],
    ['a losing press was as fast', 'boris', 300, 'lost', 0],
    ['a second phone was told it won', 'boris', 350, 'won', 1],
    ['the phone on the TV was told it lost', 'anna', 300, 'lost', 1],
  ] as const)('%s', (_, seatId, reactionMs, result, wrongWinners) => {
    const opening = makeOpening({
      presses: [makePress({ seatId, reactionMs, result })],
    });

    expect(report(opening).wrongWinners).toBe(wrongWinners);
  });

  it('accepts a winner whose press the script did not send', () => {
    const opening = makeOpening({
      winner: { seatId: 'real phone', reactionMs: 200, receivedAt: 1800 },
      presses: [makePress({ result: 'lost' })],
    });

    expect(report(opening).wrongWinners).toBe(0);
  });

  it('tells a slow thumb from a slow delivery', () => {
    const late = (sentAt: number, reactionMs: number) =>
      makePress({ seatId: 'vera', sentAt, reactionMs, result: 'late' });
    const opening = makeOpening({
      presses: [makePress(), late(1400, 290), late(1401, 700)],
    });

    expect(report(opening)).toMatchObject({
      late: 2,
      lateInTime: 1,
      beatenByLate: 1,
    });
  });

  it('notices a phone that never saw the buzzer open', () => {
    const opening = makeOpening({
      mayPress: ['anna', 'boris', 'slow', 'deaf'],
      tooSlow: ['slow'],
    });

    expect(report(opening).silent).toBe(1);
  });
});

describe('failuresOf', () => {
  it('passes a clean run, however slow', () => {
    const slow = makeOpening({
      winner: { seatId: 'anna', reactionMs: 300, receivedAt: 9000 },
    });

    expect(failuresOf(report(slow), script)).toEqual([]);
  });

  it('fails when a press got no answer', () => {
    const opening = makeOpening({
      presses: [makePress(), makePress({ seatId: 'boris', result: null })],
    });

    expect(failuresOf(report(opening), script)).toEqual([
      '1 presses got no answer',
    ]);
  });

  it('fails when a winner is wrong or missing', () => {
    const wrong = makeOpening({
      mayPress: ['boris'],
      presses: [makePress({ seatId: 'boris', result: 'won' })],
    });

    expect(failuresOf(report(wrong), { ...script, expected: 2 })).toEqual([
      '1 wrong winners',
      '1 winners instead of 2',
    ]);
  });

  it('fails when the server takes the first press instead of the best', () => {
    // Boris was sent 100 ms later with a better time: the server says "late"
    const opening = makeOpening({
      presses: [
        makePress(),
        makePress({
          seatId: 'boris',
          reactionMs: 250,
          sentAt: 1100,
          result: 'late',
        }),
      ],
    });

    expect(failuresOf(report(opening), script)).toEqual([
      '1 presses sent in time were faster than the winner, but answered "late"',
    ]);
  });

  it('fails when a phone never saw the buzzer open', () => {
    const opening = makeOpening({ mayPress: ['anna', 'boris', 'deaf'] });

    expect(failuresOf(report(opening), script)).toEqual([
      '1 times a phone never saw the buzzer open',
    ]);
  });

  it('lets only a person close an opening early', () => {
    const closed = makeOpening({
      presses: [makePress(), makePress({ seatId: 'boris', result: 'closed' })],
    });

    expect(failuresOf(report(closed), script)).toHaveLength(1);
    expect(
      failuresOf(report(closed), { ...script, hostIsScript: false })
    ).toEqual([]);
  });
});
