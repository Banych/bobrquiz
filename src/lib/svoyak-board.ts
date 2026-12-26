import type { PublicSeat, PublicView } from '@application/dtos/svoyak.dto';

export type RankedSeat = PublicSeat & { place: number };

/** The best score first; equal scores share a place. */
export const rankSeats = (seats: PublicSeat[]): RankedSeat[] =>
  seats
    .map((seat) => ({
      ...seat,
      place: 1 + seats.filter(({ score }) => score > seat.score).length,
    }))
    .sort((a, b) => a.place - b.place);

/** An unused cell, or null when the board is played. */
export const randomCell = (
  board: PublicView['board'],
  random: () => number = Math.random
): { theme: number; cell: number } | null => {
  const unused = board.flatMap(({ cells }, theme) =>
    cells.flatMap(({ used }, cell) => (used ? [] : [{ theme, cell }]))
  );
  return unused[Math.floor(random() * unused.length)] ?? null;
};

const MAX_SCORE = 1_000_000;

/** A typed score; null while it is not a whole number the server takes. */
export const readScore = (typed: string): number | null => {
  const text = typed.replace(/\s/g, '').replace(/^[−–]/, '-');
  if (!/^[-+]?\d{1,7}$/.test(text)) return null;
  const score = Number(text);
  // Adding 0 turns -0 into 0
  return Math.abs(score) <= MAX_SCORE ? score + 0 : null;
};

export const flipSign = (typed: string): string => {
  const text = typed.trim();
  return /^[-−–]/.test(text) ? text.slice(1) : `-${text}`;
};

/** With a real minus sign, which is as wide as a digit. */
export const scoreText = (score: number): string =>
  score < 0 ? `−${-score}` : String(score);

/** A changed score: "−300 → 500". */
export const changeText = ({ from, to }: { from: number; to: number }) =>
  `${scoreText(from)} → ${scoreText(to)}`;

/** What a score gains or loses: "+100", "−100". */
export const gainText = (points: number): string =>
  points > 0 ? `+${points}` : scoreText(points);
