import { SvoyakError } from './error';
import {
  describeProblem,
  giftPoints,
  MAX_PRICE,
  MELT_GRACE_MS,
  meltedPrice,
  normalCells,
  packProblems,
  RANDOM_TYPES,
  specialOf,
  type PackCell,
  type PackContent,
  type SpecialType,
} from './pack';
import type { Entry, WrittenAnswer } from './writing';

/** Of the texts on a screen; the pack's content is shown as written. */
export type Language = 'en' | 'ru';

export type CellRef = { theme: number; cell: number };

export type ScoreChange = { seatId: string; from: number; to: number };

/**
 * The clip on the TV: the question's, then the answer's once that is shown.
 * While a winner is judged the TV holds it, whatever `playing` says.
 */
export type ClipPlay = {
  /** A new one means: play from the start. */
  startId: string;
  playing: boolean;
};

export type OpenQuestion = {
  /** Null for the warm-up, which belongs to no board. */
  cell: CellRef | null;
  /**
   * 0 for the warm-up; already doubled in a `double` cell, as the host set it in
   * a `cat` one, and what was left at the last press in a `melt` one.
   */
  price: number;
  /** Seats that already answered this question wrongly. */
  answered: string[];
  /** The buzzer is open since `openedAt` (epoch ms, the database's clock). */
  opening: { id: string; openedAt: number } | null;
  /** The seat being judged. Its opening stays set until the host judges. */
  winner: { seatId: string; reactionMs: number; openingId: string } | null;
  revealed: boolean;
  /** Missing without a clip, and in games saved before clips could play. */
  clip?: ClipPlay;
  // These are missing in a normal cell, and in games saved before them
  special?: SpecialType;
  /** The TV shows what kind of cell it is, and not the question yet. */
  intro?: boolean;
  /** Who lost the price to the right answer in a `thief` cell. */
  robbed?: string;
  /** Who alone answers a `cat` cell, without a buzzer. */
  answerer?: string;
  /** In a `melt` cell: its whole price, and how long it has leaked so far. */
  melt?: { full: number; ms: number };
  /** How a `bonus` cell ended; 0 points when the host gave none. */
  gift?: { seatId: string; points: number };
  /** What the right answer to a `swap` or `flip` cell did instead of its price. */
  changed?: ScoreChange[];
  /** Whose right answer that was; the host may name another chooser meanwhile. */
  changedBy?: string;
  /**
   * In an `all` cell, once the host has opened it: phones save what they type
   * under `askId` while it is open, and never change this state.
   */
  writing?: { askId: string; open: boolean };
  /** What everybody typed, in join order, once the host has confirmed it. */
  written?: WrittenAnswer[];
};

export type GamePhase =
  | 'lobby'
  | 'board'
  | 'question'
  | 'roundEnd'
  | 'finished';

export type GameState = {
  phase: GamePhase;
  /** Index of the current round. */
  round: number;
  /** Opened cells of the current round, as "theme.cell". */
  used: string[];
  /** A seat that is missing here has 0. */
  scores: Record<string, number>;
  removed: string[];
  chooser: string | null;
  question: OpenQuestion | null;
  /** Phones and the remote choose their own. */
  tvLanguage: Language;
  // These two are missing in games saved before they existed
  /** The last seat that was right starts later: `LAST_WINNER_DELAY_MS`. */
  slowLastWinner?: boolean;
  /** The seat of the last right answer. */
  lastCorrect?: string | null;
  /**
   * What the start has made of normal cells, by "round.theme.cell"; missing when
   * no round has random surprises. No view may hold it.
   */
  surprises?: Record<string, SpecialType>;
};

export type HostAction =
  | { type: 'warmUp' }
  | { type: 'start'; chooser: string }
  | { type: 'openCell'; theme: number; cell: number }
  /** After the surprise of a special cell. */
  | { type: 'showQuestion' }
  /** Of a `cat` cell; shows the question too. */
  | { type: 'giveQuestion'; seatId: string; price: number }
  | { type: 'openBuzzer' }
  | { type: 'judge'; correct: boolean }
  /** A right answer to a `swap` or `flip` cell, for this seat's score. */
  | { type: 'changeScores'; seatId: string }
  | { type: 'giveGift'; give: boolean }
  /** Of an `all` cell: everybody types until it is closed. */
  | { type: 'openWriting' }
  | { type: 'closeWriting' }
  /** `correct` are the seats whose answers are right. */
  | { type: 'confirmWriting'; correct: string[] }
  | { type: 'nobodyKnows' }
  | { type: 'backToBoard' }
  | { type: 'playClip' }
  | { type: 'pauseClip' }
  | { type: 'restartClip' }
  /** From the TV, for a sound or a video; a picture does not start. */
  | { type: 'clipStarted'; startId: string }
  | { type: 'setChooser'; seatId: string }
  | { type: 'setScore'; seatId: string; score: number }
  | { type: 'removeSeat'; seatId: string }
  | { type: 'setTvLanguage'; language: Language }
  | { type: 'setSlowLastWinner'; on: boolean }
  | { type: 'endRound' }
  | { type: 'nextRound' }
  | { type: 'finish' };

export type SystemAction = {
  type: 'pressWon';
  openingId: string;
  seatId: string;
  reactionMs: number;
  /** The database's clock, epoch ms: a phone that was loaded again counts anew. */
  arrivedAt?: number;
};

export type RuleContext = {
  content: PackContent;
  /** Every joined seat in join order, removed ones included. */
  seatIds: string[];
  /** The database's clock, epoch ms. */
  now: number;
  newId: () => string;
  /** From 0 to below 1; `Math.random` when missing. */
  random?: () => number;
  /** What was typed; needed to confirm it. */
  entries?: Entry[];
};

/** Seats that may play at once. */
export const MAX_SEATS = 30;
/** Removed ones included, so that joining again and again ends somewhere. */
export const MAX_SEATS_EVER = 100;

/** `seatIds` holds every joined seat, removed ones included. */
export const isGameFull = (seatIds: string[], removed: string[]): boolean =>
  seatIds.length >= MAX_SEATS_EVER ||
  seatIds.filter((id) => !removed.includes(id)).length >= MAX_SEATS;

export const initialState: GameState = {
  phase: 'lobby',
  round: 0,
  used: [],
  scores: {},
  removed: [],
  chooser: null,
  question: null,
  tvLanguage: 'en',
  slowLastWinner: false,
  lastCorrect: null,
};

export const cellKey = ({ theme, cell }: CellRef): string => `${theme}.${cell}`;

export const scoreOf = (state: GameState, seatId: string): number =>
  state.scores[seatId] ?? 0;

const isWarmUp = (state: GameState): boolean => state.question?.cell === null;

/** In the lobby or its warm-up: nothing counts yet. */
export const isBeforeStart = (state: GameState): boolean =>
  state.phase === 'lobby' || isWarmUp(state);

/** The seat whose reaction gets a delay, if any. */
export const slowedSeat = (state: GameState): string | null =>
  state.slowLastWinner ? (state.lastCorrect ?? null) : null;

export const mayPress = (state: GameState, seatId: string): boolean => {
  const question = state.question;
  return (
    question !== null &&
    question.opening !== null &&
    question.winner === null &&
    !question.answered.includes(seatId) &&
    !state.removed.includes(seatId)
  );
};

const activeSeats = (state: GameState, ctx: RuleContext): string[] =>
  ctx.seatIds.filter((id) => !state.removed.includes(id));

const requireActive = (
  state: GameState,
  ctx: RuleContext,
  seatId: string
): void => {
  if (!activeSeats(state, ctx).includes(seatId)) {
    throw new SvoyakError('notFound', 'That player is not in this game');
  }
};

const requirePhase = (state: GameState, ...phases: GamePhase[]): void => {
  if (!phases.includes(state.phase)) {
    throw new SvoyakError(
      'notNow',
      `Not possible now (the game is at: ${state.phase})`
    );
  }
};

/** Ends a round or the game: not before one has started. */
const requireStarted = (state: GameState, ...phases: GamePhase[]): void => {
  requirePhase(state, ...phases);
  if (isWarmUp(state))
    throw new SvoyakError('notNow', 'The game has not started');
};

const requireQuestion = (state: GameState): OpenQuestion => {
  if (state.phase !== 'question' || !state.question) {
    throw new SvoyakError('notNow', 'No question is open');
  }
  return state.question;
};

/** The same once the TV shows it, not only the surprise. */
const requireShown = (state: GameState): OpenQuestion => {
  const question = requireQuestion(state);
  if (question.intro)
    throw new SvoyakError('notNow', 'Show the question first');
  return question;
};

/** In a round without minus a wrong answer costs nothing. */
export const isNoMinus = (state: GameState, { rounds }: PackContent): boolean =>
  !isBeforeStart(state) && rounds[state.round]?.noMinus === true;

/**
 * Who may get the question of a `cat` cell: anybody but the chooser, unless
 * nobody else is left. Empty while there is none to give. `seatIds` may hold
 * removed ones.
 */
export const receiversOf = (state: GameState, seatIds: string[]): string[] => {
  const { question, removed, chooser } = state;
  if (question?.special !== 'cat' || !question.intro) return [];
  const active = seatIds.filter((id) => !removed.includes(id));
  const others = active.filter((id) => id !== chooser);
  return others.length > 0 ? others : active;
};

/**
 * Whose score the winner may change instead of taking the price. Leaves out who
 * would keep the score they have. `seatIds` may hold removed ones.
 */
export const targetsOf = (state: GameState, seatIds: string[]): string[] => {
  const { question, removed } = state;
  if (!question?.winner) return [];
  const { seatId: winner } = question.winner;
  const active = seatIds.filter((id) => !removed.includes(id));
  switch (question.special) {
    case 'flip':
      return active.filter((id) => scoreOf(state, id) !== 0);
    case 'swap':
      return active.filter(
        (id) => scoreOf(state, id) !== scoreOf(state, winner)
      );
    default:
      return [];
  }
};

/** The active seat with the lowest score; the first to join wins a tie. */
const lowestSeat = (state: GameState, ctx: RuleContext): string | null =>
  activeSeats(state, ctx).reduce<string | null>(
    (lowest, id) =>
      lowest === null || scoreOf(state, id) < scoreOf(state, lowest)
        ? id
        : lowest,
    null
  );

/** The highest score but for `seatId`; the first to join wins a tie. */
const leaderBeside = (
  state: GameState,
  seatId: string,
  ctx: RuleContext
): string | null =>
  activeSeats(state, ctx)
    .filter((id) => id !== seatId)
    .reduce<string | null>(
      (leader, id) =>
        leader === null || scoreOf(state, id) > scoreOf(state, leader)
          ? id
          : leader,
      null
    );

const withPoints = (
  state: GameState,
  seatId: string,
  points: number
): GameState => ({
  ...state,
  scores: { ...state.scores, [seatId]: scoreOf(state, seatId) + points },
});

const cellAt = (
  { round }: GameState,
  { theme, cell }: CellRef,
  { content }: RuleContext
): PackCell | undefined => content.rounds[round]?.themes[theme]?.cells[cell];

const newPlay = (ctx: RuleContext): ClipPlay => ({
  startId: ctx.newId(),
  playing: true,
});

/** The question's clip ends here; the answer's own one starts. */
const reveal = (
  state: GameState,
  { clip: _ended, ...question }: OpenQuestion,
  ctx: RuleContext
): OpenQuestion => {
  const cell = question.cell && cellAt(state, question.cell, ctx);
  return {
    ...question,
    opening: null,
    winner: null,
    revealed: true,
    ...(cell?.answerClip && { clip: newPlay(ctx) }),
  };
};

/** Opens the buzzer for whoever has not answered yet, or reveals the answer. */
const reopenOrReveal = (
  state: GameState,
  question: OpenQuestion,
  ctx: RuleContext
): GameState => {
  const anyoneLeft = activeSeats(state, ctx).some(
    (id) => !question.answered.includes(id)
  );
  return {
    ...state,
    question: anyoneLeft
      ? {
          ...question,
          winner: null,
          opening: { id: ctx.newId(), openedAt: ctx.now },
        }
      : reveal(state, question, ctx),
  };
};

const warmUp = (state: GameState): GameState => {
  requirePhase(state, 'lobby');
  return {
    ...state,
    phase: 'question',
    question: {
      cell: null,
      price: 0,
      answered: [],
      opening: null,
      winner: null,
      revealed: false,
    },
  };
};

const surpriseKey = (round: number, ref: CellRef): string =>
  `${round}.${cellKey(ref)}`;

/** For all rounds at once, so that undoing the start draws new ones. */
const drawSurprises = (
  { rounds }: PackContent,
  random: () => number
): Record<string, SpecialType> => {
  const pick = <T>(list: readonly T[]): number =>
    Math.floor(random() * list.length);
  const drawn = rounds.flatMap((round, index) => {
    const left = normalCells(round);
    return Array.from({ length: round.surprises ?? 0 }, () => {
      const [ref] = left.splice(pick(left), 1);
      return [
        surpriseKey(index, ref),
        RANDOM_TYPES[pick(RANDOM_TYPES)],
      ] as const;
    });
  });
  return Object.fromEntries(drawn);
};

const start = (
  state: GameState,
  chooser: string,
  ctx: RuleContext
): GameState => {
  requirePhase(state, 'lobby');
  requireActive(state, ctx, chooser);
  const [problem] = packProblems(ctx.content);
  if (problem)
    throw new SvoyakError('packIncomplete', describeProblem(problem));
  // Written out, so that a seat which joined late before an undo to the lobby
  // starts with 0 too
  const zeros = Object.fromEntries(ctx.seatIds.map((id) => [id, 0]));
  const surprises = drawSurprises(ctx.content, ctx.random ?? Math.random);
  return {
    ...state,
    phase: 'board',
    chooser,
    scores: { ...zeros, ...state.scores },
    ...(Object.keys(surprises).length > 0 && { surprises }),
  };
};

const openCell = (
  state: GameState,
  ref: CellRef,
  ctx: RuleContext
): GameState => {
  requirePhase(state, 'board');
  const cell = cellAt(state, ref, ctx);
  if (!cell) throw new SvoyakError('notNow', 'That cell is not on the board');
  const key = cellKey(ref);
  if (state.used.includes(key))
    throw new SvoyakError('notNow', 'That cell was already played');
  const special =
    state.surprises?.[surpriseKey(state.round, ref)] ?? specialOf(cell.type);
  return {
    ...state,
    phase: 'question',
    used: [...state.used, key],
    question: {
      cell: { theme: ref.theme, cell: ref.cell },
      price: special === 'double' ? cell.price * 2 : cell.price,
      answered: [],
      opening: null,
      winner: null,
      revealed: false,
      ...(special === 'melt' && { melt: { full: cell.price, ms: 0 } }),
      ...(special
        ? { special, intro: true }
        : cell.clip && { clip: newPlay(ctx) }),
    },
  };
};

const giveQuestion = (
  state: GameState,
  { seatId, price }: { seatId: string; price: number },
  ctx: RuleContext
): GameState => {
  const { special, intro } = requireQuestion(state);
  if (special !== 'cat' || !intro)
    throw new SvoyakError('notNow', 'There is no question to give');
  requireActive(state, ctx, seatId);
  if (!receiversOf(state, ctx.seatIds).includes(seatId))
    throw new SvoyakError('notNow', 'The chooser cannot keep the question');
  if (!Number.isInteger(price) || price < 1 || price > MAX_PRICE)
    throw new SvoyakError('notNow', 'That is not a price');
  const shown = withQuestionShown(state, ctx);
  return { ...state, question: { ...shown, price, answerer: seatId } };
};

/** Its player was removed: the host chooses another one. */
const takeQuestionBack = (
  state: GameState,
  { clip: _ended, answerer: _removed, ...question }: OpenQuestion,
  ctx: RuleContext
): GameState => {
  const cell = question.cell && cellAt(state, question.cell, ctx);
  const price = cell?.price ?? question.price;
  return { ...state, question: { ...question, price, intro: true } };
};

const showQuestion = (state: GameState, ctx: RuleContext): GameState => {
  if (requireQuestion(state).special === 'cat')
    throw new SvoyakError('notNow', 'Give the question to a player');
  return { ...state, question: withQuestionShown(state, ctx) };
};

const withQuestionShown = (
  state: GameState,
  ctx: RuleContext
): OpenQuestion => {
  const { intro, ...question } = requireQuestion(state);
  if (!intro) throw new SvoyakError('notNow', 'The question is already shown');
  const cell = question.cell && cellAt(state, question.cell, ctx);
  return { ...question, ...(cell?.clip && { clip: newPlay(ctx) }) };
};

/** Nobody answers a gift, one player a question from the bag, and all may type. */
const hasBuzzer = ({ special }: OpenQuestion): boolean =>
  special !== 'bonus' && special !== 'cat' && special !== 'all';

const openBuzzer = (state: GameState, ctx: RuleContext): GameState => {
  const question = requireShown(state);
  if (question.opening || question.revealed || !hasBuzzer(question)) {
    throw new SvoyakError('notNow', 'The buzzer cannot be opened now');
  }
  return reopenOrReveal(state, question, ctx);
};

/** The TV may report late or twice, so what no longer fits changes nothing. */
const clipStarted = (
  state: GameState,
  startId: string,
  ctx: RuleContext
): GameState => {
  const { question } = state;
  const opensBuzzer =
    question?.clip?.startId === startId &&
    !question.opening &&
    !question.revealed &&
    hasBuzzer(question);
  return opensBuzzer ? reopenOrReveal(state, question, ctx) : state;
};

const changeClip = (
  state: GameState,
  change: (clip: ClipPlay) => ClipPlay
): GameState => {
  const question = requireQuestion(state);
  if (!question.clip) throw new SvoyakError('notNow', 'No clip is open');
  const clip = change(question.clip);
  if (clip === question.clip) return state;
  return { ...state, question: { ...question, clip } };
};

const setPlaying = (state: GameState, playing: boolean): GameState =>
  changeClip(state, (clip) =>
    clip.playing === playing ? clip : { ...clip, playing }
  );

const judge = (
  state: GameState,
  correct: boolean,
  ctx: RuleContext
): GameState => {
  const question = requireQuestion(state);
  const seatId =
    question.winner?.seatId ??
    (question.revealed ? undefined : question.answerer);
  if (!seatId) throw new SvoyakError('notNow', 'Nobody is answering');
  const counts = !isWarmUp(state);
  const loss = isNoMinus(state, ctx.content) ? 0 : question.price;
  const change = correct ? question.price : -loss;
  const scored =
    counts && change !== 0 ? withPoints(state, seatId, change) : state;
  if (correct) {
    const robbed =
      question.special === 'thief' ? leaderBeside(state, seatId, ctx) : null;
    return {
      ...(robbed ? withPoints(scored, robbed, -question.price) : scored),
      ...(counts && { chooser: seatId }),
      // The delay is for who was fast, and nobody pressed for a `cat` cell
      ...(counts && question.winner && { lastCorrect: seatId }),
      question: { ...reveal(state, question, ctx), ...(robbed && { robbed }) },
    };
  }
  const answered = [...question.answered, seatId];
  return question.answerer
    ? {
        ...scored,
        question: reveal(state, { ...question, answered }, ctx),
      }
    : reopenOrReveal(scored, { ...question, answered }, ctx);
};

/** A right answer that swaps the winner's score or turns one over. */
const changeScores = (
  state: GameState,
  target: string,
  ctx: RuleContext
): GameState => {
  const question = requireQuestion(state);
  requireActive(state, ctx, target);
  if (!question.winner || !targetsOf(state, ctx.seatIds).includes(target))
    throw new SvoyakError('notNow', 'That score cannot be changed now');
  const { seatId: winner } = question.winner;
  const theirs = scoreOf(state, target);
  const own = scoreOf(state, winner);
  const changed: ScoreChange[] =
    question.special === 'swap'
      ? [
          { seatId: winner, from: own, to: theirs },
          { seatId: target, from: theirs, to: own },
        ]
      : [{ seatId: target, from: theirs, to: -theirs }];
  const scores = Object.fromEntries(
    changed.map(({ seatId, to }) => [seatId, to])
  );
  return {
    ...state,
    scores: { ...state.scores, ...scores },
    chooser: winner,
    lastCorrect: winner,
    question: { ...reveal(state, question, ctx), changed, changedBy: winner },
  };
};

const nobodyKnows = (state: GameState, ctx: RuleContext): GameState => {
  const question = requireShown(state);
  if (question.revealed)
    throw new SvoyakError('notNow', 'The answer is already shown');
  if (!hasBuzzer(question))
    throw new SvoyakError('notNow', 'Nobody presses for this one');
  return {
    ...state,
    question: reveal(state, leakedUntilNow(question, ctx), ctx),
  };
};

/** The question after its price has leaked for another `ms`, if it does. */
const leaked = (question: OpenQuestion, ms: number): OpenQuestion => {
  if (!question.melt) return question;
  const melt = { ...question.melt, ms: question.melt.ms + ms };
  return { ...question, melt, price: meltedPrice(melt.full, melt.ms) };
};

/** Without a press the price stays where everybody has just seen it. */
const leakedUntilNow = (
  question: OpenQuestion,
  { now }: RuleContext
): OpenQuestion =>
  question.opening && !question.winner
    ? leaked(question, now - question.opening.openedAt)
    : question;

/** The chooser gets it, and goes on choosing. */
const giveGift = (
  state: GameState,
  give: boolean,
  ctx: RuleContext
): GameState => {
  const question = requireShown(state);
  const cell = question.cell && cellAt(state, question.cell, ctx);
  if (question.special !== 'bonus' || question.revealed || !cell)
    throw new SvoyakError('notNow', 'There is no gift to give');
  const shown = reveal(state, question, ctx);
  const { chooser } = state;
  // Everybody was removed
  if (!chooser) return { ...state, question: shown };
  const points = give ? giftPoints(cell) : 0;
  return {
    ...withPoints(state, chooser, points),
    question: { ...shown, gift: { seatId: chooser, points } },
  };
};

const openWriting = (state: GameState, ctx: RuleContext): GameState => {
  const question = requireShown(state);
  if (question.special !== 'all' || question.writing)
    throw new SvoyakError('notNow', 'Writing cannot be opened now');
  const writing = { askId: ctx.newId(), open: true };
  return { ...state, question: { ...question, writing } };
};

const closeWriting = (state: GameState): GameState => {
  const question = requireQuestion(state);
  if (!question.writing?.open)
    throw new SvoyakError('notNow', 'Nobody is writing');
  const writing = { ...question.writing, open: false };
  return { ...state, question: { ...question, writing } };
};

/**
 * The price goes to each right answer, and a wrong one costs nothing. The host
 * may tick a seat without a text too: its phone may have failed.
 */
const confirmWriting = (
  state: GameState,
  correct: string[],
  ctx: RuleContext
): GameState => {
  const question = requireQuestion(state);
  if (!question.writing || question.writing.open || question.revealed)
    throw new SvoyakError('notNow', 'There are no answers to confirm');
  correct.forEach((id) => requireActive(state, ctx, id));
  const typed = new Map(
    ctx.entries?.map(({ seatId, answer }) => [seatId, answer])
  );
  const written = activeSeats(state, ctx).map((seatId) => ({
    seatId,
    answer: typed.get(seatId) ?? '',
    correct: correct.includes(seatId),
  }));
  const scored = written
    .filter((answer) => answer.correct)
    .reduce(
      (next, { seatId }) => withPoints(next, seatId, question.price),
      state
    );
  return { ...scored, question: { ...reveal(state, question, ctx), written } };
};

const backToBoard = (state: GameState, ctx: RuleContext): GameState => {
  if (!requireQuestion(state).revealed) {
    throw new SvoyakError('notNow', 'Show the answer first');
  }
  if (isWarmUp(state)) return { ...state, phase: 'lobby', question: null };
  const cellCount = ctx.content.rounds[state.round].themes.reduce(
    (sum, theme) => sum + theme.cells.length,
    0
  );
  return {
    ...state,
    phase: state.used.length >= cellCount ? 'roundEnd' : 'board',
    question: null,
  };
};

const removeSeat = (
  state: GameState,
  seatId: string,
  ctx: RuleContext
): GameState => {
  requireActive(state, ctx, seatId);
  const removed: GameState = { ...state, removed: [...state.removed, seatId] };
  const next: GameState = {
    ...removed,
    chooser:
      state.chooser === seatId ? lowestSeat(removed, ctx) : state.chooser,
  };
  const question = next.question;
  if (question?.answerer === seatId && !question.revealed)
    return takeQuestionBack(next, question, ctx);
  if (!question?.opening) return next;
  if (question.winner?.seatId === seatId) {
    return reopenOrReveal(next, question, ctx);
  }
  const anyoneLeft = activeSeats(next, ctx).some(
    (id) => !question.answered.includes(id)
  );
  return anyoneLeft
    ? next
    : { ...next, question: reveal(next, leakedUntilNow(question, ctx), ctx) };
};

const nextRound = (state: GameState, ctx: RuleContext): GameState => {
  requirePhase(state, 'roundEnd');
  if (state.round + 1 >= ctx.content.rounds.length) {
    throw new SvoyakError('notNow', 'That was the last round');
  }
  return {
    ...state,
    phase: 'board',
    round: state.round + 1,
    used: [],
    chooser: lowestSeat(state, ctx),
  };
};

const pressWon = (state: GameState, action: SystemAction): GameState => {
  const question = state.question;
  if (
    question?.opening?.id !== action.openingId ||
    !mayPress(state, action.seatId)
  ) {
    return state;
  }
  const { openingId, seatId, reactionMs, arrivedAt } = action;
  const { openedAt } = question.opening;
  // The phone's own time decides, unless the server knows it to be far too short
  const atLeast = (arrivedAt ?? openedAt) - openedAt - MELT_GRACE_MS;
  return {
    ...state,
    question: {
      ...leaked(question, Math.max(reactionMs, atLeast)),
      winner: { openingId, seatId, reactionMs },
    },
  };
};

/**
 * The rules of the game. Never changes `state`; throws a `SvoyakError` when
 * the action is not possible now. A winner for an opening that is already over,
 * a late report of a clip, or a score, chooser, language or switch that is already
 * set, returns the same state.
 */
export const reduce = (
  state: GameState,
  action: HostAction | SystemAction,
  ctx: RuleContext
): GameState => {
  switch (action.type) {
    case 'warmUp':
      return warmUp(state);
    case 'start':
      return start(state, action.chooser, ctx);
    case 'openCell':
      return openCell(state, action, ctx);
    case 'showQuestion':
      return showQuestion(state, ctx);
    case 'giveQuestion':
      return giveQuestion(state, action, ctx);
    case 'openBuzzer':
      return openBuzzer(state, ctx);
    case 'pressWon':
      return pressWon(state, action);
    case 'judge':
      return judge(state, action.correct, ctx);
    case 'changeScores':
      return changeScores(state, action.seatId, ctx);
    case 'giveGift':
      return giveGift(state, action.give, ctx);
    case 'openWriting':
      return openWriting(state, ctx);
    case 'closeWriting':
      return closeWriting(state);
    case 'confirmWriting':
      return confirmWriting(state, action.correct, ctx);
    case 'nobodyKnows':
      return nobodyKnows(state, ctx);
    case 'backToBoard':
      return backToBoard(state, ctx);
    case 'playClip':
      return setPlaying(state, true);
    case 'pauseClip':
      return setPlaying(state, false);
    case 'restartClip':
      return changeClip(state, () => newPlay(ctx));
    case 'clipStarted':
      return clipStarted(state, action.startId, ctx);
    case 'setChooser':
      requireActive(state, ctx, action.seatId);
      if (state.chooser === action.seatId) return state;
      return { ...state, chooser: action.seatId };
    case 'setScore':
      requireActive(state, ctx, action.seatId);
      if (scoreOf(state, action.seatId) === action.score) return state;
      return {
        ...state,
        scores: { ...state.scores, [action.seatId]: action.score },
      };
    case 'removeSeat':
      return removeSeat(state, action.seatId, ctx);
    case 'setTvLanguage':
      if (state.tvLanguage === action.language) return state;
      return { ...state, tvLanguage: action.language };
    case 'setSlowLastWinner':
      if (Boolean(state.slowLastWinner) === action.on) return state;
      return { ...state, slowLastWinner: action.on };
    case 'endRound':
      requireStarted(state, 'board', 'question');
      return { ...state, phase: 'roundEnd', question: null };
    case 'nextRound':
      return nextRound(state, ctx);
    case 'finish':
      requireStarted(state, 'board', 'question', 'roundEnd');
      return { ...state, phase: 'finished', question: null };
  }
};
