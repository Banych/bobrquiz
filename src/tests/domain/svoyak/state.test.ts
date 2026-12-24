import { describe, expect, it } from 'vitest';
import {
  initialState,
  mayPress,
  reduce,
  type GameState,
  type HostAction,
  type SystemAction,
} from '@domain/svoyak/state';
import { makePack } from './fixtures';

type Action = HostAction | SystemAction;

const makeContext = (rounds = 1) => {
  let opened = 0;
  return {
    content: makePack(rounds),
    seatIds: ['a', 'b', 'c'],
    now: 1000,
    newId: () => `o${++opened}`,
  };
};

const play = (actions: Action[], rounds = 1): GameState => {
  const ctx = makeContext(rounds);
  return actions.reduce(
    (state, action) => reduce(state, action, ctx),
    initialState
  );
};

const start = (chooser: string): Action => ({ type: 'start', chooser });
const open = (theme: number, cell: number): Action => ({
  type: 'openCell',
  theme,
  cell,
});
const openBuzzer: Action = { type: 'openBuzzer' };
const judge = (correct: boolean): Action => ({ type: 'judge', correct });
const nobodyKnows: Action = { type: 'nobodyKnows' };
const backToBoard: Action = { type: 'backToBoard' };
const score = (seatId: string, value: number): Action => ({
  type: 'setScore',
  seatId,
  score: value,
});
const won = (seatId: string, openingId = 'o1'): Action => ({
  type: 'pressWon',
  openingId,
  seatId,
  reactionMs: 300,
});
const open100 = [start('a'), open(0, 0), openBuzzer];
const skipCell = (theme: number, cell: number) => [
  open(theme, cell),
  nobodyKnows,
  backToBoard,
];
const wholeRound = [
  ...skipCell(0, 0),
  ...skipCell(0, 1),
  ...skipCell(1, 0),
  ...skipCell(1, 1),
];

describe('a question', () => {
  it('opens with the price of its cell and a closed buzzer', () => {
    const state = play([start('a'), open(1, 1)]);
    expect(state.phase).toBe('question');
    expect(state.question).toEqual({
      cell: { theme: 1, cell: 1 },
      price: 200,
      answered: [],
      opening: null,
      winner: null,
      revealed: false,
    });
    expect(state.used).toEqual(['1.1']);
    expect(mayPress(state, 'a')).toBe(false);
  });

  it('records when the buzzer opened', () => {
    expect(play(open100).question?.opening).toEqual({
      id: 'o1',
      openedAt: 1000,
    });
  });

  it('correct adds the price, reveals, and makes the winner the chooser', () => {
    const state = play([...open100, won('b'), judge(true)]);
    expect(state.scores.b).toBe(100);
    expect(state.chooser).toBe('b');
    expect(state.question?.revealed).toBe(true);
  });

  it('wrong takes the price and reopens for the others at once', () => {
    const state = play([...open100, won('b'), judge(false)]);
    expect(state.scores.b).toBe(-100);
    expect(state.question?.opening?.id).toBe('o2');
    expect(state.question?.winner).toBeNull();
    expect(['a', 'b', 'c'].map((seat) => mayPress(state, seat))).toEqual([
      true,
      false,
      true,
    ]);
  });

  it('reveals when the last seat was wrong, and the chooser stays', () => {
    const state = play([
      ...open100,
      won('a'),
      judge(false),
      won('b', 'o2'),
      judge(false),
      won('c', 'o3'),
      judge(false),
    ]);
    expect(state.question).toMatchObject({ revealed: true, opening: null });
    expect(state.chooser).toBe('a');
  });

  it('nobody knows reveals without changing scores or the chooser', () => {
    const state = play([...open100, nobodyKnows]);
    expect(state.question).toMatchObject({ revealed: true, opening: null });
    expect(state.scores).toEqual({});
    expect(state.chooser).toBe('a');
  });

  it('ignores a winner for an opening that is closed or already won', () => {
    const state = play([...open100, won('b')]);
    expect(reduce(state, won('c'), makeContext())).toEqual(state);
    const reopened = play([...open100, won('b'), judge(false)]);
    expect(reduce(reopened, won('c', 'o1'), makeContext())).toEqual(reopened);
  });

  it('ignores a winner who may not press', () => {
    const state = play([...open100, won('b'), judge(false)]);
    expect(reduce(state, won('b', 'o2'), makeContext())).toEqual(state);
  });

  it('lets nobody press while a winner is being judged', () => {
    const state = play([...open100, won('b')]);
    expect(mayPress(state, 'c')).toBe(false);
  });
});

describe('rounds', () => {
  it('returns to the board while cells are left', () => {
    const state = play([start('a'), ...skipCell(0, 0)]);
    expect(state).toMatchObject({ phase: 'board', question: null });
  });

  it('ends after the last cell; the lowest score starts the next', () => {
    const ended = [
      start('a'),
      score('a', 300),
      score('b', -100),
      score('c', 200),
      ...wholeRound,
    ];
    expect(play(ended, 2).phase).toBe('roundEnd');
    expect(play([...ended, { type: 'nextRound' }], 2)).toMatchObject({
      phase: 'board',
      round: 1,
      used: [],
      chooser: 'b',
      scores: { a: 300, b: -100, c: 200 },
    });
  });

  it('can end early, from the board or a question', () => {
    expect(play([start('a'), { type: 'endRound' }])).toMatchObject({
      phase: 'roundEnd',
      question: null,
    });
    expect(play([...open100, { type: 'endRound' }])).toMatchObject({
      phase: 'roundEnd',
      question: null,
    });
  });

  it('can finish at any time after the start', () => {
    expect(play([...open100, { type: 'finish' }])).toMatchObject({
      phase: 'finished',
      question: null,
    });
  });
});

describe('seats', () => {
  it('removing the winner reopens the buzzer', () => {
    const state = play([
      ...open100,
      won('b'),
      { type: 'removeSeat', seatId: 'b' },
    ]);
    expect(state.question).toMatchObject({
      winner: null,
      opening: { id: 'o2' },
    });
    expect(mayPress(state, 'b')).toBe(false);
  });

  it('removing the chooser picks the lowest score', () => {
    const state = play([
      start('a'),
      score('b', -100),
      { type: 'removeSeat', seatId: 'a' },
    ]);
    expect(state.chooser).toBe('b');
  });

  it('removing the last seat that could press reveals the answer', () => {
    const state = play([
      ...open100,
      won('a'),
      judge(false),
      won('b', 'o2'),
      judge(false),
      { type: 'removeSeat', seatId: 'c' },
    ]);
    expect(state.question).toMatchObject({ revealed: true, opening: null });
  });

  it('the host can name another chooser', () => {
    expect(
      play([start('a'), { type: 'setChooser', seatId: 'c' }]).chooser
    ).toBe('c');
  });
});

describe('refusals', () => {
  it.each<[string, Action[]]>([
    ['a used cell', [start('a'), ...skipCell(0, 0), open(0, 0)]],
    ['a cell outside the board', [start('a'), open(0, 2)]],
    ['a negative cell', [start('a'), open(0, -1)]],
    ['a cell in the lobby', [open(0, 0)]],
    ['a second cell during a question', [...open100, open(0, 1)]],
    ['a judgement with no winner', [...open100, judge(true)]],
    ['a second judgement', [...open100, won('b'), judge(true), judge(true)]],
    ['opening the buzzer twice', [...open100, openBuzzer]],
    ['the buzzer after the reveal', [...open100, nobodyKnows, openBuzzer]],
    ['the board before the reveal', [...open100, backToBoard]],
    [
      'a round after the last',
      [start('a'), ...wholeRound, { type: 'nextRound' }],
    ],
    ['starting with an unknown chooser', [start('z')]],
    ['starting twice', [start('a'), start('a')]],
    ['scoring an unknown seat', [start('a'), score('z', 1)]],
    ['finishing in the lobby', [{ type: 'finish' }]],
  ])('refuses %s', (_name, actions) => {
    expect(() => play(actions)).toThrow();
  });

  it('refuses to start an incomplete pack', () => {
    const ctx = makeContext();
    ctx.content.rounds[0].themes[0].cells[0].question = '';
    expect(() => reduce(initialState, start('a'), ctx)).toThrow(
      'Round 1, Бобры, 100: question is missing'
    );
  });

  it('never changes the state it was given', () => {
    const before = play([...open100, won('b')]);
    const copy = structuredClone(before);
    reduce(before, judge(false), makeContext());
    expect(before).toEqual(copy);
  });
});

describe('an action that changes nothing', () => {
  it('returns the same state', () => {
    const ctx = makeContext();
    const state = play([start('a'), score('b', 200)]);

    expect(reduce(state, score('b', 200), ctx)).toBe(state);
    expect(reduce(state, score('c', 0), ctx)).toBe(state);
    expect(reduce(state, { type: 'setChooser', seatId: 'a' }, ctx)).toBe(state);
  });
});
