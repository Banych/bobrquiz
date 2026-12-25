/** The approved soft set, in the order in which players get them. */
export const SEAT_COLORS = [
  '#ffe08a',
  '#ffab9f',
  '#a5defa',
  '#aee8b4',
  '#ffc0e2',
  '#d0c0ff',
  '#ffcb8f',
  '#a3e8dc',
  '#e2f3a0',
  '#bccdff',
  '#e6cdb2',
  '#cfd5de',
] as const;

/**
 * The colour of a seat, from its `color` in the public view. They repeat after
 * the last one, so the name always stands beside the colour.
 */
export const seatColor = (index: number): string =>
  SEAT_COLORS[index % SEAT_COLORS.length] ?? SEAT_COLORS[0];
