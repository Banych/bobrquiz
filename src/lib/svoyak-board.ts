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

/** With a real minus sign, which is as wide as a digit. */
export const scoreText = (score: number): string =>
  score < 0 ? `−${-score}` : String(score);
