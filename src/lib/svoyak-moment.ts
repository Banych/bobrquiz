import type { PublicView } from '@application/dtos/svoyak.dto';

/** What has just happened on the TV, to be animated and heard. */
export type Moment =
  | { kind: 'join'; seatIds: string[] }
  | { kind: 'board' }
  /** Null in the warm-up, which has no cell. */
  | { kind: 'open'; cell: { theme: number; cell: number } | null }
  | { kind: 'buzzer' }
  | { kind: 'press'; seatId: string }
  | { kind: 'right'; seatId: string; from: number; to: number }
  | { kind: 'wrong'; seatId: string; from: number; to: number }
  | { kind: 'reveal' }
  | { kind: 'roundEnd' }
  | { kind: 'finished' };

const scoreIn = ({ seats }: PublicView, seatId: string): number | null =>
  seats.find(({ id }) => id === seatId)?.score ?? null;

/** The first cell that is played in `next` and was not in `before`. */
const openedCell = (before: PublicView, next: PublicView) => {
  for (const [theme, { cells }] of next.board.entries()) {
    const cell = cells.findIndex(
      ({ used }, index) => used && !before.board[theme]?.cells[index]?.used
    );
    if (cell !== -1) return { theme, cell };
  }
  return null;
};

/** Each question uses up a cell, so the same board means the same question. */
const isSameQuestion = (before: PublicView, next: PublicView): boolean =>
  before.question !== null &&
  next.question !== null &&
  before.question.warmUp === next.question.warmUp &&
  before.roundNumber === next.roundNumber &&
  openedCell(before, next) === null &&
  openedCell(next, before) === null;

const inSameQuestion = (
  before: PublicView,
  next: PublicView
): Moment | null => {
  const was = before.question;
  const now = next.question;
  // From a shown answer the only way inside the question is an undo
  if (!was || !now || was.revealed) return null;

  const { winner } = now;
  if (winner) {
    const isNew =
      was.winner?.seatId !== winner.seatId || was.openingId !== now.openingId;
    // Undoing "Wrong" brings the winner back into an opening that was over
    const isUndo =
      !was.winner && was.openingId !== null && was.openingId !== now.openingId;
    return isNew && !isUndo ? { kind: 'press', seatId: winner.seatId } : null;
  }

  const answering = was.winner?.seatId;
  if (now.revealed) {
    // The TV may have missed the press; the chooser is who was right
    const seatId = now.warmUp ? answering : next.chooser;
    const from = seatId ? scoreIn(before, seatId) : null;
    const to = seatId ? scoreIn(next, seatId) : null;
    if (
      seatId &&
      from !== null &&
      to !== null &&
      (now.warmUp || (now.price > 0 && to - from === now.price))
    ) {
      return { kind: 'right', seatId, from, to };
    }
  }

  if (answering) {
    const from = scoreIn(before, answering);
    const to = scoreIn(next, answering);
    const isReopened =
      now.openingId !== null && now.openingId !== was.openingId;
    // A removed winner is gone from the seats, and was not wrong
    if (
      from !== null &&
      to !== null &&
      (now.warmUp ? isReopened : now.price > 0 && from - to === now.price)
    ) {
      return { kind: 'wrong', seatId: answering, from, to };
    }
  }

  if (now.revealed) return { kind: 'reveal' };
  return now.openingId !== null && was.openingId === null
    ? { kind: 'buzzer' }
    : null;
};

/**
 * Names the moment between two states of the game, or null when there is
 * nothing to animate: the first state after a reload, a change the host makes
 * by hand, or an undo. The TV may miss states in between.
 */
export const momentBetween = (
  before: PublicView | null,
  next: PublicView
): Moment | null => {
  if (!before || before.version >= next.version) return null;
  const isSameRound = before.roundNumber === next.roundNumber;

  switch (next.phase) {
    case 'lobby': {
      if (before.phase !== 'lobby') return null;
      const known = new Set(before.seats.map(({ id }) => id));
      const seatIds = next.seats
        .map(({ id }) => id)
        .filter((id) => !known.has(id));
      return seatIds.length > 0 ? { kind: 'join', seatIds } : null;
    }
    case 'board': {
      const isNextRound =
        before.phase === 'roundEnd' && next.roundNumber > before.roundNumber;
      return before.phase === 'lobby' || isNextRound ? { kind: 'board' } : null;
    }
    case 'question': {
      if (!next.question) return null;
      if (isSameQuestion(before, next)) return inSameQuestion(before, next);
      // Undoing "Back to the board" returns to a shown answer
      if (next.question.revealed || next.question.winner) return null;
      if (before.phase !== 'board' && before.phase !== 'lobby') return null;
      return next.question.openingId === null
        ? { kind: 'open', cell: openedCell(before, next) }
        : { kind: 'buzzer' };
    }
    case 'roundEnd':
      return isSameRound &&
        (before.phase === 'board' || before.phase === 'question')
        ? { kind: 'roundEnd' }
        : null;
    case 'finished':
      return before.phase === 'finished' ? null : { kind: 'finished' };
  }
};
