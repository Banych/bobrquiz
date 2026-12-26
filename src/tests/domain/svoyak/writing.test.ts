import { describe, expect, it } from 'vitest';
import { SvoyakError, type SvoyakErrorCode } from '@domain/svoyak/error';
import {
  initialState,
  mayPress,
  reduce,
  type GameState,
  type HostAction,
} from '@domain/svoyak/state';
import { isSameAnswer } from '@domain/svoyak/writing';
import { makePack } from './fixtures';

const content = makePack();
Object.assign(content.rounds[0].themes[0].cells[0], {
  type: 'all',
  answerClip: { id: 'clip-1' },
});

const entries = [
  { seatId: 'c', answer: 'Dam' },
  { seatId: 'a', answer: 'Lodge' },
];

const run = (from: GameState, ...actions: HostAction[]): GameState => {
  let ids = 0;
  return actions.reduce(
    (state, action) =>
      reduce(state, action, {
        content,
        seatIds: ['a', 'b', 'c'],
        now: 1000,
        newId: () => `id-${++ids}`,
        entries,
      }),
    from
  );
};

const openWriting: HostAction = { type: 'openWriting' };
const closeWriting: HostAction = { type: 'closeWriting' };
const confirm = (...correct: string[]): HostAction => ({
  type: 'confirmWriting',
  correct,
});

const board: GameState = {
  ...initialState,
  phase: 'board',
  chooser: 'a',
  lastCorrect: 'b',
  scores: { a: 0, b: -50, c: 0 },
};
const surprise = run(board, { type: 'openCell', theme: 0, cell: 0 });
const shown = run(surprise, { type: 'showQuestion' });
const writing = run(shown, openWriting);
const closed = run(writing, closeWriting);

const codeOf = (act: () => unknown): SvoyakErrorCode | null => {
  try {
    act();
    return null;
  } catch (error) {
    return error instanceof SvoyakError ? error.code : null;
  }
};

describe('an answer from everybody', () => {
  it('is typed after the question, without a buzzer', () => {
    expect(surprise.question).toMatchObject({ special: 'all', intro: true });
    expect(shown.question?.writing).toBeUndefined();
    expect(writing.question).toMatchObject({
      writing: { askId: 'id-1', open: true },
      opening: null,
    });
    expect(mayPress(writing, 'a')).toBe(false);
  });

  it('keeps its ask when it is closed', () => {
    expect(closed.question?.writing).toEqual({ askId: 'id-1', open: false });
    expect(closed.scores).toEqual(board.scores);
  });

  it('brings the price to each right answer, and a wrong one costs nothing', () => {
    const done = run(closed, confirm('b', 'c'));
    expect(done.scores).toEqual({ a: 0, b: 50, c: 100 });
    // In join order; b had no text, and the host ticked it all the same
    expect(done.question?.written).toEqual([
      { seatId: 'a', answer: 'Lodge', correct: false },
      { seatId: 'b', answer: '', correct: true },
      { seatId: 'c', answer: 'Dam', correct: true },
    ]);
    expect(done.question).toMatchObject({
      revealed: true,
      clip: { playing: true },
    });
  });

  it('leaves the chooser and the last winner as they were', () => {
    expect(run(closed, confirm('c'))).toMatchObject({
      chooser: 'a',
      lastCorrect: 'b',
    });
  });

  it('counts a seat once, and may have no right answer at all', () => {
    expect(run(closed, confirm('c', 'c')).scores.c).toBe(100);
    const nobody = run(closed, confirm());
    expect(nobody.scores).toEqual(board.scores);
    expect(run(nobody, { type: 'backToBoard' }).phase).toBe('board');
  });

  it('leaves out a removed player', () => {
    const without = run(closed, { type: 'removeSeat', seatId: 'c' });
    expect(codeOf(() => run(without, confirm('c')))).toBe('notFound');
    const { question } = run(without, confirm('a'));
    expect(question?.written?.map(({ seatId }) => seatId)).toEqual(['a', 'b']);
  });

  it.each<[string, GameState, HostAction]>([
    ['opening it during the surprise', surprise, openWriting],
    ['opening it twice', writing, openWriting],
    ['opening it again once closed', closed, openWriting],
    ['opening it after the answer', run(closed, confirm()), openWriting],
    ['closing it before it is open', shown, closeWriting],
    ['closing it twice', closed, closeWriting],
    ['confirming before it is open', shown, confirm()],
    ['confirming while they write', writing, confirm()],
    ['confirming twice', run(closed, confirm()), confirm()],
    ['a buzzer', shown, { type: 'openBuzzer' }],
    ['a judgement', closed, { type: 'judge', correct: true }],
    ['"Nobody knows"', writing, { type: 'nobodyKnows' }],
    [
      'writing in a normal cell',
      run(board, { type: 'openCell', theme: 0, cell: 1 }),
      openWriting,
    ],
  ])('refuses %s', (_, state, action) =>
    expect(codeOf(() => run(state, action))).toBe('notNow')
  );
});

describe('isSameAnswer', () => {
  it.each([
    ['  ПЛОТИНА ', 'плотина', true],
    ['и\u{306}од', 'йод', true],
    ['плотины', 'плотина', false],
    ['', '', false],
    [' ', 'плотина', false],
  ])('%j against %j: %s', (typed, right, same) =>
    expect(isSameAnswer(typed, right)).toBe(same)
  );
});
