import type { PublicView, ScoreChange } from '@application/dtos/svoyak.dto';

/** What has just happened on the TV, to be animated and heard. */
export type Moment =
  | { kind: 'join'; seatIds: string[] }
  | { kind: 'board' }
  /** Null in the warm-up, which has no cell. */
  | {
      /** A special cell shows its surprise first, and then opens without a cell. */
      kind: 'open' | 'special';
      cell: { theme: number; cell: number } | null;
    }
  | { kind: 'buzzer' }
  | { kind: 'press'; seatId: string }
  /**
   * `robbed` lost the points to the right answer; `changed` are the scores that
   * it changed instead of bringing points.
   */
  | ({
      kind: 'right';
      robbed?: ScoreChange;
      changed?: ScoreChange[];
    } & ScoreChange)
  | ({ kind: 'wrong' } & ScoreChange)
  | ({ kind: 'gift' } & ScoreChange)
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
export const isSameCell = (before: PublicView, next: PublicView): boolean =>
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
  // From a shown answer, or back to the surprise, the only way is an undo
  if (!was || !now || was.revealed || now.intro) return null;

  const change = (seatId: string): ScoreChange | null => {
    const from = scoreIn(before, seatId);
    const to = scoreIn(next, seatId);
    return from === null || to === null ? null : { seatId, from, to };
  };
  const isRight = (seatId: string): boolean => {
    const score = change(seatId);
    return !!score && now.price > 0 && score.to - score.from === now.price;
  };
  const isWrong = (seatId: string, price = now.price): boolean => {
    const score = change(seatId);
    return !!score && price > 0 && score.from - score.to === price;
  };

  if (now.winner) {
    const { seatId } = now.winner;
    // Undoing "Wrong" also brings a winner: into an opening that was over, or
    // in place of somebody whose own answer was not judged
    const isPress = was.winner
      ? was.winner.seatId !== seatId &&
        // A leaking price has fallen since
        isWrong(was.winner.seatId, was.price)
      : was.openingId === null || was.openingId === now.openingId;
    return isPress ? { kind: 'press', seatId } : null;
  }

  if (now.gift) {
    const score = now.gift.points === 0 ? null : change(now.gift.seatId);
    return score ? { kind: 'gift', ...score } : { kind: 'reveal' };
  }

  const { changed, changedBy } = now;
  if (changed.length > 0) {
    const score = changedBy && change(changedBy);
    return score ? { kind: 'right', ...score, changed } : { kind: 'reveal' };
  }

  // The TV may have missed the press, but the chooser is who was right
  if (now.revealed && next.chooser && isRight(next.chooser)) {
    const score = change(next.chooser);
    const robbed = now.robbed ? change(now.robbed) : null;
    if (score) return { kind: 'right', ...score, ...(robbed && { robbed }) };
  }

  const isReopened =
    now.openingId !== null &&
    was.openingId !== null &&
    now.openingId !== was.openingId;
  const wrong =
    was.winner?.seatId ??
    // Until then a changed score is the host's own correction
    (now.revealed ? now.answerer : null) ??
    (isReopened ? next.seats.find(({ id }) => isWrong(id))?.id : undefined);
  // A removed winner is gone from the seats, and was not wrong
  const score = wrong ? change(wrong) : null;
  // One who may press again was not judged: the host undid and reopened
  const isOut =
    score !== null && isReopened && !now.mayPress.includes(score.seatId);
  // Without a loss the score tells nothing. An answer that was not right and is
  // shown was wrong, but in the warm-up nothing tells a right one either
  const isFree = now.warmUp || next.noMinus;
  const isFreeWrong = isOut || (now.revealed && !now.warmUp);
  if (score && (isFree ? isFreeWrong : isWrong(score.seatId))) {
    return { kind: 'wrong', ...score };
  }

  // Also for every answer in the warm-up: without points nothing tells a right
  // one from the last wrong one
  if (now.revealed) return { kind: 'reveal' };
  if (now.openingId !== null && was.openingId === null)
    return { kind: 'buzzer' };
  return was.intro ? { kind: 'open', cell: null } : null;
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
      if (isSameCell(before, next)) return inSameQuestion(before, next);
      // Undoing "Back to the board" returns to a shown answer
      if (next.question.revealed || next.question.winner) return null;
      const cell = openedCell(before, next);
      const isNew = next.question.warmUp
        ? before.phase === 'lobby'
        : before.phase === 'board' &&
          before.roundNumber === next.roundNumber &&
          cell !== null;
      if (!isNew) return null;
      if (next.question.intro) return { kind: 'special', cell };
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
