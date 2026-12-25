/** Presses this close to the first one compete on reaction time. */
export const PRESS_WINDOW_MS = 400;
/** Lets a press that arrived in time finish saving. */
export const PRESS_GRACE_MS = 50;
/** Nobody reacts faster than this. */
export const MIN_REACTION_MS = 80;
/** Added to the reaction of the last winner while the host's switch is on. */
export const LAST_WINNER_DELAY_MS = 200;

/** `arrivedAt` is the database's clock, epoch ms. */
export type Press = {
  id: string;
  seatId: string;
  reactionMs: number;
  arrivedAt: number;
};

/** The nearest plausible reaction, in whole ms. */
export const clampReaction = (reactionMs: number, openForMs: number): number =>
  Math.round(Math.max(MIN_REACTION_MS, Math.min(reactionMs, openForMs)));

const firstArrival = (presses: Press[]): number =>
  Math.min(...presses.map(({ arrivedAt }) => arrivedAt));

const inWindow = (press: Press, presses: Press[]): boolean =>
  press.arrivedAt <= firstArrival(presses) + PRESS_WINDOW_MS;

/** The better reaction; when equal, the first to arrive. */
const beats = (press: Press, other: Press): boolean =>
  press.reactionMs === other.reactionMs
    ? press.arrivedAt < other.arrivedAt
    : press.reactionMs < other.reactionMs;

export const pickWinner = (presses: Press[]): Press | null =>
  presses
    .filter((press) => inWindow(press, presses))
    .reduce<Press | null>(
      (best, press) => (best === null || beats(press, best) ? press : best),
      null
    );

/** How long until the winner may be picked; 0 when it is time, or nobody pressed. */
export const windowLeft = (presses: Press[], now: number): number =>
  presses.length === 0
    ? 0
    : Math.max(
        0,
        firstArrival(presses) + PRESS_WINDOW_MS + PRESS_GRACE_MS - now
      );

/** Late: arrived after the window, or would beat a winner that is already fixed. */
export const isLate = (
  press: Press,
  presses: Press[],
  winner: { seatId: string; reactionMs: number } | null
): boolean => {
  if (winner?.seatId === press.seatId) return false;
  if (!inWindow(press, presses)) return true;
  if (!winner) return false;
  const winning = presses.find(({ seatId }) => seatId === winner.seatId);
  return winning ? beats(press, winning) : press.reactionMs < winner.reactionMs;
};
