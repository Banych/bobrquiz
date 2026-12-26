import { describe, expect, it } from 'vitest';
import { toPublicView } from '@application/mappers/svoyak-views';
import {
  initialState,
  reduce,
  type GameState,
  type HostAction,
  type SystemAction,
} from '@domain/svoyak/state';
import { momentBetween } from '@lib/svoyak-moment';
import type { CellType } from '@domain/svoyak/pack';
import { makePack } from '../domain/svoyak/fixtures';

const IDS = ['misha', 'lena', 'anya'];
let openings = 0;

/** Plays with the real rules, so that the views are ones the TV can get. */
const play = (
  from: GameState,
  ...actions: (HostAction | SystemAction)[]
): GameState =>
  actions.reduce(
    (state, action) =>
      reduce(state, action, {
        content: makePack(2),
        seatIds: IDS,
        now: 1000,
        newId: () => `opening-${(openings += 1)}`,
      }),
    from
  );

const view = (state: GameState, version: number, ids = IDS) =>
  toPublicView(
    {
      id: 'g1',
      packId: null,
      ownerId: 'owner',
      joinCode: 'ABCD',
      content: makePack(2),
      state,
      version,
      canUndo: false,
      now: 1000,
    },
    ids.map((id) => ({
      id,
      gameId: 'g1',
      name: id,
      tokenHash: id,
      moveOpen: false,
      tested: false,
      startScore: 0,
    }))
  );

const moment = (before: GameState, next: GameState) =>
  momentBetween(view(before, 1), view(next, 2));

const press = (state: GameState, seatId: string): GameState =>
  play(state, {
    type: 'pressWon',
    openingId: state.question?.opening?.id ?? '',
    seatId,
    reactionMs: 310,
  });

const right: HostAction = { type: 'judge', correct: true };
const wrong: HostAction = { type: 'judge', correct: false };

const lobby = initialState;
const board = play(lobby, { type: 'start', chooser: 'misha' });
const question = play(board, { type: 'openCell', theme: 1, cell: 1 });
const buzzer = play(question, { type: 'openBuzzer' });
const pressed = press(buzzer, 'lena');
const correct = play(pressed, right);
const reopened = play(pressed, wrong);
const nobody = play(buzzer, { type: 'nobodyKnows' });
const roundEnd = play(correct, { type: 'endRound' });
const finished = play(roundEnd, { type: 'finish' });

const removed = play(lobby, { type: 'removeSeat', seatId: 'lena' });
const pressedAfterRemoval = press(
  play(pressed, { type: 'removeSeat', seatId: 'lena' }),
  'misha'
);
const backAfterNobody = play(nobody, { type: 'backToBoard' });
const backUnopened = play(
  question,
  { type: 'nobodyKnows' },
  { type: 'backToBoard' }
);

const LENA_RIGHT = { kind: 'right', seatId: 'lena', from: 0, to: 200 };

describe('momentBetween', () => {
  it.each([
    ['the board appears', lobby, board, { kind: 'board' }],
    [
      'a question opens',
      board,
      question,
      { kind: 'open', cell: { theme: 1, cell: 1 } },
    ],
    ['the buzzer opens', question, buzzer, { kind: 'buzzer' }],
    ['a press', buzzer, pressed, { kind: 'press', seatId: 'lena' }],
    ['right', pressed, correct, LENA_RIGHT],
    [
      'wrong',
      pressed,
      reopened,
      { kind: 'wrong', seatId: 'lena', from: 0, to: -200 },
    ],
    ['nobody knows', buzzer, nobody, { kind: 'reveal' }],
    ['the round ends', correct, roundEnd, { kind: 'roundEnd' }],
    [
      'the next round',
      roundEnd,
      play(roundEnd, { type: 'nextRound' }),
      { kind: 'board' },
    ],
    ['the game ends', roundEnd, finished, { kind: 'finished' }],
    [
      'the game ends early',
      board,
      play(board, { type: 'finish' }),
      { kind: 'finished' },
    ],
  ])('names it: %s', (_, before, next, expected) =>
    expect(moment(before, next)).toEqual(expected)
  );

  it('names the players who joined the lobby, which keeps its version', () => {
    expect(momentBetween(view(lobby, 1, ['misha']), view(lobby, 1))).toEqual({
      kind: 'join',
      seatIds: ['lena', 'anya'],
    });
    expect(momentBetween(view(lobby, 1), view(lobby, 1))).toBeNull();
    expect(momentBetween(view(board, 1, ['misha']), view(board, 1))).toBeNull();
  });

  it('says wrong when the last player who could answer was wrong', () => {
    const last = press(play(press(reopened, 'misha'), wrong), 'anya');
    const over = play(last, wrong);
    expect(over.question?.revealed).toBe(true);
    expect(moment(last, over)).toMatchObject({ kind: 'wrong', seatId: 'anya' });
  });

  it.each([
    ['a press', question, pressed, { kind: 'press', seatId: 'lena' }],
    ['a right answer', buzzer, correct, LENA_RIGHT],
    [
      'the next press after a wrong one',
      pressed,
      press(reopened, 'misha'),
      { kind: 'press', seatId: 'misha' },
    ],
    ['the open buzzer', board, buzzer, { kind: 'buzzer' }],
    [
      'a wrong answer',
      buzzer,
      reopened,
      { kind: 'wrong', seatId: 'lena', from: 0, to: -200 },
    ],
    [
      'the next round',
      correct,
      play(roundEnd, { type: 'nextRound' }),
      { kind: 'board' },
    ],
  ])('still names it when states in between were missed: %s', (_, a, b, m) =>
    expect(moment(a, b)).toEqual(m)
  );

  it.each([
    ['start', board, lobby],
    ['open cell', question, board],
    ['open buzzer', buzzer, question],
    ['open buzzer, after a press', pressed, question],
    ['right', correct, pressed],
    ['wrong', reopened, pressed],
    ['wrong, after the next press', press(reopened, 'misha'), pressed],
    ['remove, in the lobby', removed, lobby],
    ['remove, after the next press', pressedAfterRemoval, pressed],
    ['back to the board and nobody knows', backAfterNobody, buzzer],
    ['the same, with the buzzer never opened', backUnopened, question],
    [
      'next round and end round, over an open question',
      play(question, { type: 'endRound' }, { type: 'nextRound' }),
      question,
    ],
    ['nobody knows', nobody, buzzer],
    ['back to the board', play(correct, { type: 'backToBoard' }), correct],
    ['end round', roundEnd, correct],
    ['next round', play(roundEnd, { type: 'nextRound' }), roundEnd],
    ['finish', finished, roundEnd],
  ])('is still when the host undoes: %s', (_, before, next) =>
    expect(moment(before, next)).toBeNull()
  );

  it.each<[string, GameState, HostAction]>([
    ['back to the board', correct, { type: 'backToBoard' }],
    ['a score', board, { type: 'setScore', seatId: 'lena', score: 200 }],
    [
      'a score while judging',
      pressed,
      { type: 'setScore', seatId: 'lena', score: -200 },
    ],
    ['the chooser', board, { type: 'setChooser', seatId: 'lena' }],
    ['the language', pressed, { type: 'setTvLanguage', language: 'ru' }],
    ['a removed player', board, { type: 'removeSeat', seatId: 'misha' }],
    ['a removed winner', pressed, { type: 'removeSeat', seatId: 'lena' }],
  ])('is still when the host changes: %s', (_, before, action) =>
    expect(moment(before, play(before, action))).toBeNull()
  );

  it('is still for the first state and for one that is not newer', () => {
    expect(momentBetween(null, view(pressed, 2))).toBeNull();
    expect(momentBetween(view(buzzer, 2), view(pressed, 2))).toBeNull();
    expect(momentBetween(view(buzzer, 3), view(pressed, 2))).toBeNull();
  });

  describe('in the warm-up, which gives no points', () => {
    const open = play(lobby, { type: 'warmUp' });
    const ready = play(open, { type: 'openBuzzer' });
    const won = press(ready, 'anya');

    it.each([
      ['open', lobby, open, { kind: 'open', cell: null }],
      ['buzzer', open, ready, { kind: 'buzzer' }],
      ['press', ready, won, { kind: 'press', seatId: 'anya' }],
      ['right', won, play(won, right), { kind: 'reveal' }],
      [
        'wrong',
        won,
        play(won, wrong),
        { kind: 'wrong', seatId: 'anya', from: 0, to: 0 },
      ],
      [
        'nobody',
        ready,
        play(ready, { type: 'nobodyKnows' }),
        { kind: 'reveal' },
      ],
    ])('names it: %s', (_, before, next, expected) =>
      expect(moment(before, next)).toEqual(expected)
    );

    it('does not call the last wrong answer right', () => {
      const last = press(play(press(play(won, wrong), 'misha'), wrong), 'lena');
      const over = play(last, wrong);
      expect(over.question?.revealed).toBe(true);
      expect(moment(last, over)).toEqual({ kind: 'reveal' });
    });

    it('is still when the host undoes "Wrong" after the next press', () =>
      expect(moment(press(play(won, wrong), 'misha'), won)).toBeNull());

    it('is still when the host undoes and opens the buzzer again', () =>
      expect(moment(won, play(open, { type: 'openBuzzer' }))).toBeNull());

    it('names the board of the first round', () =>
      expect(moment(open, board)).toEqual({ kind: 'board' }));
  });
});

describe('the moments of special cells', () => {
  const special = (type: CellType, points?: number) => {
    const content = makePack(2);
    Object.assign(content.rounds[0].themes[0].cells[0], { type, points });
    const go = (from: GameState, ...actions: (HostAction | SystemAction)[]) =>
      actions.reduce(
        (state, action) =>
          reduce(state, action, {
            content,
            seatIds: IDS,
            now: 1000,
            newId: () => `opening-${(openings += 1)}`,
          }),
        from
      );
    const surprise = go(board, { type: 'openCell', theme: 0, cell: 0 });
    const shown = go(surprise, { type: 'showQuestion' });
    return { go, surprise, shown };
  };
  const OPEN = { kind: 'open', cell: null };

  it('has the surprise, then the question, and no undo of either', () => {
    const { surprise, shown } = special('double');
    const cell = { theme: 0, cell: 0 };
    expect(moment(board, surprise)).toEqual({ kind: 'special', cell });
    expect(moment(surprise, shown)).toEqual(OPEN);
    expect(moment(shown, surprise)).toBeNull();
    expect(moment(surprise, board)).toBeNull();
  });

  it('knows a doubled answer, right and wrong', () => {
    const { go, shown } = special('double');
    const won = press(go(shown, { type: 'openBuzzer' }), 'lena');
    const change = { seatId: 'lena', from: 0 };
    expect(moment(won, go(won, right))).toEqual({
      kind: 'right',
      ...change,
      to: 200,
    });
    expect(moment(won, go(won, wrong))).toEqual({
      kind: 'wrong',
      ...change,
      to: -200,
    });
  });

  it('names who was robbed, and nobody after a wrong answer', () => {
    const { go, shown } = special('thief');
    const won = press(go(shown, { type: 'openBuzzer' }), 'lena');
    const over = go(won, right);
    expect(moment(won, over)).toEqual({
      kind: 'right',
      seatId: 'lena',
      from: 0,
      to: 100,
      robbed: { seatId: 'misha', from: 0, to: -100 },
    });
    expect(moment(over, won)).toBeNull();
    expect(moment(won, go(won, wrong))).toEqual({
      kind: 'wrong',
      seatId: 'lena',
      from: 0,
      to: -100,
    });
  });

  it('names a right answer by the scores it changed', () => {
    const { go, shown } = special('swap');
    const scored = go(shown, { type: 'setScore', seatId: 'anya', score: -100 });
    const won = press(go(scored, { type: 'openBuzzer' }), 'lena');
    const over = go(won, { type: 'changeScores', seatId: 'anya' });
    const lost = { seatId: 'lena', from: 0, to: -100 };
    expect(moment(won, over)).toEqual({
      kind: 'right',
      ...lost,
      changed: [lost, { seatId: 'anya', from: -100, to: 0 }],
    });
    expect(moment(over, won)).toBeNull();
    expect(moment(won, go(won, right))).toMatchObject({
      kind: 'right',
      to: 100,
    });
    expect(moment(won, go(won, wrong))).toMatchObject({
      kind: 'wrong',
      to: -100,
    });
  });

  it('names who was right when another score was turned over', () => {
    const { go, shown } = special('flip');
    const scored = go(shown, { type: 'setScore', seatId: 'anya', score: 300 });
    const won = press(go(scored, { type: 'openBuzzer' }), 'lena');
    expect(
      moment(won, go(won, { type: 'changeScores', seatId: 'anya' }))
    ).toEqual({
      kind: 'right',
      seatId: 'lena',
      from: 0,
      to: 0,
      changed: [{ seatId: 'anya', from: 300, to: -300 }],
    });
  });

  it.each([
    // The same as the price must not look like a right answer
    [100, { kind: 'gift', seatId: 'misha', from: 0, to: 100 }],
    [-50, { kind: 'gift', seatId: 'misha', from: 0, to: -50 }],
    [0, { kind: 'reveal' }],
  ])('knows a gift of %i', (points, expected) => {
    const { go, shown } = special('bonus', points);
    const given = go(shown, { type: 'giveGift', give: true });
    expect(moment(shown, given)).toEqual(expected);
    expect(moment(given, shown)).toBeNull();
    const kept = go(shown, { type: 'giveGift', give: false });
    expect(moment(shown, kept)).toEqual({ kind: 'reveal' });
  });
});

describe('the moments of the bag, the leak and rounds without minus', () => {
  const setUp = (type: CellType, noMinus = false) => {
    const content = makePack(2);
    content.rounds[0].noMinus = noMinus;
    Object.assign(content.rounds[0].themes[0].cells[0], { type, price: 500 });
    const go = (from: GameState, ...actions: (HostAction | SystemAction)[]) =>
      actions.reduce(
        (state, action) =>
          reduce(state, action, {
            content,
            seatIds: IDS,
            now: 1000,
            newId: () => `opening-${(openings += 1)}`,
          }),
        from
      );
    const viewOf = (state: GameState, version: number) => ({
      ...view(state, version),
      noMinus,
    });
    const between = (before: GameState, next: GameState) =>
      momentBetween(viewOf(before, 1), viewOf(next, 2));
    const pressAt = (state: GameState, seatId: string, reactionMs: number) =>
      go(state, {
        type: 'pressWon',
        openingId: state.question?.opening?.id ?? '',
        seatId,
        reactionMs,
      });
    const opened = go(board, { type: 'openCell', theme: 0, cell: 0 });
    return { go, between, pressAt, opened };
  };
  const lena = (from: number, to: number) => ({ seatId: 'lena', from, to });

  it.each([
    [false, { kind: 'wrong', ...lena(0, -300) }],
    [true, { kind: 'wrong', ...lena(0, 0) }],
  ])('names the answer to a question from the bag: %s', (noMinus, lost) => {
    const { go, between, opened } = setUp('cat', noMinus);
    const given = go(opened, {
      type: 'giveQuestion',
      seatId: 'lena',
      price: 300,
    });
    expect(between(opened, given)).toEqual({ kind: 'open', cell: null });
    expect(between(given, opened)).toBeNull();
    const isRight = go(given, right);
    expect(between(given, isRight)).toEqual({
      kind: 'right',
      ...lena(0, 300),
    });
    expect(between(isRight, given)).toBeNull();
    const isWrong = go(given, wrong);
    expect(between(given, isWrong)).toEqual(lost);
    expect(between(isWrong, given)).toBeNull();
    const corrected = go(given, {
      type: 'setScore',
      seatId: 'lena',
      score: -300,
    });
    expect(between(given, corrected)).toBeNull();
  });

  it('knows a press after a wrong one that cost more', () => {
    const { go, between, pressAt, opened } = setUp('melt');
    const ready = go(opened, { type: 'showQuestion' }, { type: 'openBuzzer' });
    const first = pressAt(ready, 'lena', 1000);
    const again = go(first, wrong);
    expect(between(first, again)).toEqual({
      kind: 'wrong',
      ...lena(0, -500),
    });
    const second = pressAt(again, 'misha', 6000);
    expect(second.question?.price).toBe(400);
    expect(between(first, second)).toEqual({ kind: 'press', seatId: 'misha' });
    expect(between(second, first)).toBeNull();
    expect(between(second, go(second, right))).toMatchObject({
      kind: 'right',
      to: 400,
    });
  });

  it('knows a wrong answer that cost nothing', () => {
    const { go, between, pressAt, opened } = setUp('normal', true);
    const ready = go(opened, { type: 'openBuzzer' });
    const won = pressAt(ready, 'lena', 300);
    const lost = { kind: 'wrong', ...lena(0, 0) };
    const again = go(won, wrong);
    expect(between(won, again)).toEqual(lost);
    expect(between(again, won)).toBeNull();
    // The host undid the press and opened the buzzer again
    expect(between(won, go(opened, { type: 'openBuzzer' }))).toBeNull();
    const alone = go(
      won,
      { type: 'removeSeat', seatId: 'misha' },
      { type: 'removeSeat', seatId: 'anya' }
    );
    expect(between(alone, go(alone, wrong))).toEqual(lost);
    expect(between(won, go(won, right))).toEqual({
      kind: 'right',
      ...lena(0, 500),
    });
    expect(between(ready, go(ready, { type: 'nobodyKnows' }))).toEqual({
      kind: 'reveal',
    });
  });
});
