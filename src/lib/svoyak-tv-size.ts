/** An average letter of the heavy font, as a part of its size. */
const LETTER = 0.68;

const round = (value: number): number => Math.round(value * 100) / 100;

/**
 * A font size that keeps `text` on one line in `widthVw` of the screen, and is
 * never above `maxVmin`. Names have up to 40 letters.
 */
export const fitText = (
  text: string,
  maxVmin: number,
  widthVw: number
): string => {
  const letters = Math.max(1, [...text].length);
  return `min(${maxVmin}vmin, ${round(widthVw / (letters * LETTER))}vw)`;
};

/**
 * The size at which no word of a phone's message has to break, but never too
 * small to read: a very long name breaks instead.
 */
export const messageSize = (text: string): string => {
  const words = text.split(/[\s-]+/);
  const longest = words.reduce((a, b) => (b.length > a.length ? b : a), '');
  return `max(1.5rem, min(4.5rem, ${fitText(longest, 15, 88)}))`;
};

/** What the keys of the board share, in vw, and the gap at each of them. */
const KEYS_WIDTH = 51;
const KEY_GAP = 1.8;

/** One size for every price of a board, so that the longest fits its key. */
export const priceSize = (
  board: { cells: { price: number }[] }[],
  columns: number
): string => {
  const longest = Math.max(
    0,
    ...board.flatMap(({ cells }) => cells.map(({ price }) => price))
  );
  const isCrowded = columns > 6 || board.length > 6;
  return fitText(
    String(longest),
    isCrowded ? 5 : 7,
    KEYS_WIDTH / columns - KEY_GAP
  );
};

/** One row of players up to 12, then two, then three. */
export const stripColumns = (seats: number): number => {
  if (seats <= 12) return Math.max(1, seats);
  return Math.ceil(seats / (seats <= 24 ? 2 : 3));
};

export const stripRows = (seats: number): number =>
  Math.max(1, Math.ceil(seats / stripColumns(seats)));
