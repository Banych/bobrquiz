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

/**
 * A join does not raise the version. With a higher one, a new name may also be
 * a removed player whom an undo brought back.
 */
const joinedLobby = (before: PublicView, next: PublicView): Moment | null => {
  if (next.phase !== 'lobby') return null;
  const seatIds = next.seats
    .map(({ id }) => id)
    .filter((id) => scoreIn(before, id) === null);
  return seatIds.length > 0 ? { kind: 'join', seatIds } : null;
};

const inSameQuestion = (
  before: PublicView,
  next: PublicView
): Moment | null => {
  const was = before.question;
  const now = next.question;
  // From a shown answer the only way inside the question is an undo
  if (!was || !now || was.revealed) return null;

  const change = (seatId: string) => {
    const from = scoreIn(before, seatId);
    const to = scoreIn(next, seatId);
    return from === null || to === null ? null : { seatId, from, to };
  };
  const isRight = (seatId: string): boolean => {
    const score = change(seatId);
    return !!score && now.price > 0 && score.to - score.from === now.price;
  };
  const isWrong = (seatId: string): boolean => {
    const score = change(seatId);
    return !!score && now.price > 0 && score.from - score.to === now.price;
  };

  if (now.winner) {
    const { seatId } = now.winner;
    // Undoing "Wrong" also brings a winner: into an opening that was over, or
    // in place of somebody whose own answer was not judged
    const isPress = was.winner
      ? was.winner.seatId !== seatId && isWrong(was.winner.seatId)
      : was.openingId === null || was.openingId === now.openingId;
    return isPress ? { kind: 'press', seatId } : null;
  }

  // The TV may have missed the press, but the chooser is who was right
  if (now.revealed && next.chooser && isRight(next.chooser)) {
    const score = change(next.chooser);
    if (score) return { kind: 'right', ...score };
  }

  const isReopened =
    now.openingId !== null &&
    was.openingId !== null &&
    now.openingId !== was.openingId;
  const wrong =
    was.winner?.seatId ??
    (isReopened ? next.seats.find(({ id }) => isWrong(id))?.id : undefined);
  // A removed winner is gone from the seats, and was not wrong
  const score = wrong ? change(wrong) : null;
  if (
    score &&
    (now.warmUp
      ? // One who may press again was not judged: the host undid and reopened
        isReopened && !now.mayPress.includes(score.seatId)
      : isWrong(score.seatId))
  ) {
    return { kind: 'wrong', ...score };
  }

  // Also for every answer in the warm-up: without points nothing tells a right
  // one from the last wrong one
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
  if (!before) return null;
  if (before.version === next.version) return joinedLobby(before, next);
  if (before.version > next.version) return null;

  switch (next.phase) {
    case 'lobby':
      return null;
    case 'board':
      return before.phase === 'lobby' ||
        before.question?.warmUp ||
        next.roundNumber > before.roundNumber
        ? { kind: 'board' }
        : null;
    case 'question': {
      if (!next.question) return null;
      if (isSameQuestion(before, next)) return inSameQuestion(before, next);
      // Undoing "Back to the board" returns to a shown answer
      if (next.question.revealed || next.question.winner) return null;
      const cell = openedCell(before, next);
      const isNew = next.question.warmUp
        ? before.phase === 'lobby'
        : before.phase === 'board' &&
          before.roundNumber === next.roundNumber &&
          cell !== null;
      if (!isNew) return null;
      return next.question.openingId === null
        ? { kind: 'open', cell }
        : { kind: 'buzzer' };
    }
    case 'roundEnd':
      return before.roundNumber === next.roundNumber &&
        (before.phase === 'board' || before.phase === 'question')
        ? { kind: 'roundEnd' }
        : null;
    case 'finished':
      return before.phase === 'finished' ? null : { kind: 'finished' };
  }
};
