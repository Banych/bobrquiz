import type { RoundClip } from '@application/dtos/svoyak-clip.dto';
import type {
  AnswerLink,
  OpenClip,
  PublicView,
  RemoteView,
  TvView,
} from '@application/dtos/svoyak.dto';
import type {
  GameRecord,
  SeatRecord,
} from '@domain/repositories/svoyak-repository';
import { isLate, type Press } from '@domain/svoyak/buzzer';
import { giftPoints, type PackCell } from '@domain/svoyak/pack';
import {
  cellKey,
  isBeforeStart,
  isNoMinus,
  mayPress,
  receiversOf,
  scoreOf,
  slowedSeat,
  targetsOf,
} from '@domain/svoyak/state';
import { isSameAnswer, type Entry } from '@domain/svoyak/writing';

const activeSeats = ({ state }: GameRecord, seats: SeatRecord[]) =>
  seats.filter(({ id }) => !state.removed.includes(id));

/** The cell being played, with everything prepared for it; none in the warm-up. */
const openCell = ({ content, state }: GameRecord): PackCell | null => {
  if (!state.question?.cell) return null;
  const { theme, cell } = state.question.cell;
  return content.rounds[state.round].themes[theme].cells[cell];
};

const toOpenClip = (game: GameRecord, clips: RoundClip[]): OpenClip | null => {
  const { question } = game.state;
  const cell = openCell(game);
  const ref = question?.revealed ? cell?.answerClip : cell?.clip;
  if (!question?.clip || !ref) return null;
  const { startId, playing } = question.clip;
  const { id, from, to } = ref;
  const file = clips.find((clip) => clip.id === id);
  return {
    startId,
    playing,
    ...(from !== undefined && { from }),
    ...(to !== undefined && { to }),
    file: file ? { kind: file.kind, url: file.url } : null,
  };
};

/** An uploaded clip takes the place of the link. */
const linkOf = (cell: PackCell | null): AnswerLink | null => {
  if (!cell?.answerLink || cell.answerClip) return null;
  const { url, from, to } = cell.answerLink;
  return {
    url,
    ...(from !== undefined && { from }),
    ...(to !== undefined && { to }),
  };
};

const toPublicBoard = ({ content, state }: GameRecord): PublicView['board'] =>
  isBeforeStart(state)
    ? []
    : content.rounds[state.round].themes.map(({ name, cells }, theme) => ({
        theme: name,
        cells: cells.map(({ price }, cell) => ({
          price,
          used: state.used.includes(cellKey({ theme, cell })),
        })),
      }));

const toPublicQuestion = (
  { content, state, now }: GameRecord,
  seats: SeatRecord[]
): PublicView['question'] => {
  const { question } = state;
  if (!question) return null;
  const { winner, cell, melt, opening } = question;
  const openMs = opening && !winner ? Math.max(0, now - opening.openedAt) : 0;
  return {
    theme: cell && content.rounds[state.round].themes[cell.theme].name,
    price: question.price,
    openingId: question.opening?.id ?? null,
    mayPress: seats.map(({ id }) => id).filter((id) => mayPress(state, id)),
    winner: winner && { seatId: winner.seatId, reactionMs: winner.reactionMs },
    revealed: question.revealed,
    warmUp: cell === null,
    slowed: slowedSeat(state),
    // Of the opened cell, as the rules have noted it: never from the pack
    special: question.special ?? null,
    intro: question.intro ?? false,
    answerer: question.answerer ?? null,
    leak: melt ? { full: melt.full, ms: melt.ms, openMs } : null,
    robbed: question.robbed ?? null,
    gift: question.gift ?? null,
    changed: question.changed ?? [],
    changedBy: question.changedBy ?? null,
    writing: question.writing
      ? { askId: question.writing.askId, open: question.writing.open }
      : null,
    right: (question.written ?? [])
      .filter(({ correct }) => correct)
      .map(({ seatId }) => seatId),
  };
};

/**
 * What everybody may see. Names every field it copies: a new field of a cell
 * or a seat stays hidden until it is added here.
 */
export const toPublicView = (
  game: GameRecord,
  seats: SeatRecord[]
): PublicView => {
  const { content, state } = game;
  const joinOrder = new Map(seats.map(({ id }, index) => [id, index]));
  return {
    gameId: game.id,
    version: game.version,
    joinCode: game.joinCode,
    tvLanguage: state.tvLanguage,
    phase: state.phase,
    roundName: content.rounds[state.round]?.name ?? null,
    roundNumber: state.round + 1,
    roundCount: content.rounds.length,
    noMinus: isNoMinus(state, content),
    surprises: isBeforeStart(state)
      ? 0
      : (content.rounds[state.round]?.surprises ?? 0),
    board: toPublicBoard(game),
    seats: activeSeats(game, seats).map(({ id, name, tested }) => ({
      id,
      name,
      score: scoreOf(state, id),
      tested,
      color: joinOrder.get(id) ?? 0,
    })),
    chooser: state.chooser,
    question: toPublicQuestion(game, seats),
  };
};

/** What each player in the game has typed, in join order; '' for nothing. */
const typedAnswers = (
  game: GameRecord,
  seats: SeatRecord[],
  entries: Entry[]
): Entry[] => {
  const { question } = game.state;
  if (!question?.writing || question.revealed) return [];
  const typed = new Map(entries.map(({ seatId, answer }) => [seatId, answer]));
  return activeSeats(game, seats).map(({ id }) => ({
    seatId: id,
    answer: typed.get(id) ?? '',
  }));
};

const countWritten = (typed: Entry[]): number =>
  typed.filter(({ answer }) => answer !== '').length;

/**
 * `clips` are the files of the current round, and `entries` what was typed for
 * the open question. The TV learns only how many there are.
 */
export const toTvView = (
  game: GameRecord,
  seats: SeatRecord[],
  clips: RoundClip[],
  entries: Entry[] = []
): TvView => {
  const cell = openCell(game);
  return {
    public: toPublicView(game, seats),
    questionText: game.state.question?.intro ? null : (cell?.question ?? null),
    answer: game.state.question?.revealed ? (cell?.answer ?? null) : null,
    clip: toOpenClip(game, clips),
    answerLink: game.state.question?.revealed ? linkOf(cell) : null,
    wroteCount: countWritten(typedAnswers(game, seats, entries)),
    written: (game.state.question?.written ?? []).map(
      ({ seatId, answer, correct }) => ({ seatId, answer, correct })
    ),
    // By address, whose random part has nothing to do with the cells
    loadAhead: [...new Set(clips.map(({ url }) => url))].sort(),
  };
};

/**
 * `presses` are those of the current opening, `clips` those of the round, and
 * `entries` what was typed for the open question.
 */
export const toRemoteView = (
  game: GameRecord,
  seats: SeatRecord[],
  presses: Press[],
  clips: RoundClip[],
  entries: Entry[] = []
): RemoteView => {
  const cell = openCell(game);
  const { removed, question } = game.state;
  const seatIds = seats.map(({ id }) => id);
  const typed = typedAnswers(game, seats, entries);
  // A removed seat's press doesn't count when the winner is picked either
  const counted = presses.filter(({ seatId }) => !removed.includes(seatId));
  return {
    public: toPublicView(game, seats),
    questionText: cell?.question ?? null,
    answer: cell?.answer ?? null,
    note: cell?.note ?? null,
    presses: counted
      .map((press) => ({
        seatId: press.seatId,
        reactionMs: press.reactionMs,
        late: isLate(press, counted, question?.winner ?? null),
      }))
      .sort(
        (a, b) => Number(a.late) - Number(b.late) || a.reactionMs - b.reactionMs
      ),
    canUndo: game.canUndo,
    moving: activeSeats(game, seats)
      .filter(({ moveOpen }) => moveOpen)
      .map(({ id }) => id),
    slowLastWinner: game.state.slowLastWinner ?? false,
    clip: toOpenClip(game, clips),
    hasAnswerLink: linkOf(cell) !== null,
    giftPoints: cell && question?.special === 'bonus' ? giftPoints(cell) : null,
    receivers: receiversOf(game.state, seatIds),
    targets: targetsOf(game.state, seatIds),
    wroteCount: countWritten(typed),
    answers: question?.writing?.open
      ? []
      : typed.map(({ seatId, answer }) => ({
          seatId,
          answer,
          matches: isSameAnswer(answer, cell?.answer ?? ''),
        })),
  };
};
