import type { PressResult } from '@application/dtos/svoyak.dto';

/** One press the script sent. Times are `performance.now()` of the script. */
export type SentPress = {
  seatId: string;
  reactionMs: number;
  sentAt: number;
  /** Null when no answer came, after the phone's own retries. */
  result: PressResult['result'] | null;
};

/** One opening of the buzzer, as the script saw it. */
export type Opening = {
  id: string;
  /** The script's seats whose button worked when the buzzer opened. */
  mayPress: string[];
  presses: SentPress[];
  /** Seats that saw the opening, and its end before their thumb was down. */
  tooSlow: string[];
  /** As the TV got it. */
  winner: { seatId: string; reactionMs: number; receivedAt: number } | null;
};

export type BuzzReport = {
  openings: number;
  winners: number;
  /** First press sent → winner on the TV. Null without a winner. */
  medianMs: number | null;
  p95Ms: number | null;
  maxMs: number | null;
  sent: number;
  /** Presses without an answer. */
  lost: number;
  /** Answered `closed`: the server did not count them. */
  closed: number;
  late: number;
  /** Late although sent within the press window: the network or the server was slow. */
  lateInTime: number;
  /**
   * Of those, with a better reaction than the winner. The server answers
   * `late` to every press that beats a winner, so a wrong choice shows here.
   */
  beatenByLate: number;
  /** Times a phone never saw the buzzer open. */
  silent: number;
  wrongWinners: number;
};

/** The nearest-rank percentile of an ascending list. */
const percentile = (sorted: number[], part: number): number | null =>
  sorted.length === 0
    ? null
    : sorted[Math.max(0, Math.ceil(part * sorted.length) - 1)];

const firstSentAt = ({ presses }: Opening): number =>
  Math.min(...presses.map(({ sentAt }) => sentAt));

/**
 * The winner is wrong when a press that lost the comparison had a better
 * reaction, or when a phone was told something else than the TV shows. The
 * winner may be a real phone, which the script knows only from the TV.
 */
const isWrongWinner = ({ winner, presses }: Opening): boolean =>
  presses.some(({ seatId, reactionMs, result }) => {
    if (!winner) return result === 'won';
    if (seatId === winner.seatId) return result === 'lost' || result === 'late';
    return (
      result === 'won' || (result === 'lost' && reactionMs < winner.reactionMs)
    );
  });

const silentIn = ({ mayPress, presses, tooSlow }: Opening): number =>
  mayPress.filter(
    (id) =>
      !tooSlow.includes(id) && !presses.some(({ seatId }) => seatId === id)
  ).length;

/** `windowMs` is how long after the first press another one still competes. */
export const reportOn = (openings: Opening[], windowMs: number): BuzzReport => {
  const presses = openings.flatMap((opening) =>
    opening.presses.map((press) => ({
      ...press,
      inTime: press.sentAt <= firstSentAt(opening) + windowMs,
      isFaster:
        opening.winner !== null && press.reactionMs < opening.winner.reactionMs,
    }))
  );
  const late = presses.filter(({ result }) => result === 'late');
  const times = openings
    .flatMap((opening) =>
      opening.winner && opening.presses.length > 0
        ? [opening.winner.receivedAt - firstSentAt(opening)]
        : []
    )
    .sort((a, b) => a - b);
  return {
    openings: openings.length,
    winners: openings.filter(({ winner }) => winner !== null).length,
    medianMs: percentile(times, 0.5),
    p95Ms: percentile(times, 0.95),
    maxMs: percentile(times, 1),
    sent: presses.length,
    lost: presses.filter(({ result }) => result === null).length,
    closed: presses.filter(({ result }) => result === 'closed').length,
    late: late.length,
    lateInTime: late.filter(({ inTime }) => inTime).length,
    beatenByLate: late.filter(({ inTime, isFaster }) => inTime && isFaster)
      .length,
    silent: openings.reduce((sum, opening) => sum + silentIn(opening), 0),
    wrongWinners: openings.filter(isWrongWinner).length,
  };
};

/**
 * What makes the run fail; time alone never does. With a person as the host, an
 * opening may be skipped, which closes it for presses on their way.
 */
export const failuresOf = (
  report: BuzzReport,
  { expected, hostIsScript }: { expected: number; hostIsScript: boolean }
): string[] => {
  const failures: string[] = [];
  if (report.lost > 0) failures.push(`${report.lost} presses got no answer`);
  if (report.wrongWinners > 0)
    failures.push(`${report.wrongWinners} wrong winners`);
  if (report.beatenByLate > 0)
    failures.push(
      `${report.beatenByLate} presses sent in time were faster than the winner, but answered "late"`
    );
  if (report.silent > 0)
    failures.push(`${report.silent} times a phone never saw the buzzer open`);
  if (report.winners < expected)
    failures.push(`${report.winners} winners instead of ${expected}`);
  if (hostIsScript && report.closed > 0)
    failures.push(`${report.closed} presses were answered "closed"`);
  return failures;
};
