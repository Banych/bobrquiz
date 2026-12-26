import { describe, expect, it } from 'vitest';
import { SvoyakError, type SvoyakErrorCode } from '@domain/svoyak/error';
import {
  initialState,
  mayPress,
  receiversOf,
  reduce,
  slowedSeat,
  targetsOf,
  type GameState,
  type HostAction,
  type SystemAction,
} from '@domain/svoyak/state';
import { RANDOM_TYPES, type PackCell } from '@domain/svoyak/pack';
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
    expect(state.scores).toEqual({ a: 0, b: 0, c: 0 });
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
  it.each<[string, SvoyakErrorCode, Action[]]>([
    ['a used cell', 'notNow', [start('a'), ...skipCell(0, 0), open(0, 0)]],
    ['a cell outside the board', 'notNow', [start('a'), open(0, 2)]],
    ['a negative cell', 'notNow', [start('a'), open(0, -1)]],
    ['a cell in the lobby', 'notNow', [open(0, 0)]],
    ['a second cell during a question', 'notNow', [...open100, open(0, 1)]],
    ['a judgement with no question', 'notNow', [start('a'), judge(true)]],
    ['a judgement with no winner', 'notNow', [...open100, judge(true)]],
    [
      'a second judgement',
      'notNow',
      [...open100, won('b'), judge(true), judge(true)],
    ],
    ['opening the buzzer twice', 'notNow', [...open100, openBuzzer]],
    ['a second reveal', 'notNow', [...open100, nobodyKnows, nobodyKnows]],
    [
      'the buzzer after the reveal',
      'notNow',
      [...open100, nobodyKnows, openBuzzer],
    ],
    ['the board before the reveal', 'notNow', [...open100, backToBoard]],
    [
      'a round after the last',
      'notNow',
      [start('a'), ...wholeRound, { type: 'nextRound' }],
    ],
    ['starting with an unknown chooser', 'notFound', [start('z')]],
    ['starting twice', 'notNow', [start('a'), start('a')]],
    ['scoring an unknown seat', 'notFound', [start('a'), score('z', 1)]],
    [
      'an unknown chooser',
      'notFound',
      [start('a'), { type: 'setChooser', seatId: 'z' }],
    ],
    [
      'removing a seat twice',
      'notFound',
      [
        start('a'),
        { type: 'removeSeat', seatId: 'b' },
        { type: 'removeSeat', seatId: 'b' },
      ],
    ],
    [
      'the next round from the board',
      'notNow',
      [start('a'), { type: 'nextRound' }],
    ],
    ['ending a round in the lobby', 'notNow', [{ type: 'endRound' }]],
    ['finishing in the lobby', 'notNow', [{ type: 'finish' }]],
  ])('refuses %s', (_name, code, actions) => {
    expect(() => play(actions)).toThrow(SvoyakError);
    expect(() => play(actions)).toThrow(expect.objectContaining({ code }));
  });

  it('refuses to start an incomplete pack', () => {
    const ctx = makeContext();
    ctx.content.rounds[0].themes[0].cells[0].question = '';
    expect(() => reduce(initialState, start('a'), ctx)).toThrow(
      new SvoyakError('packIncomplete', 'Round 1, Бобры, 100: questionMissing')
    );
    expect(() => reduce(initialState, start('a'), ctx)).toThrow(
      expect.objectContaining({ code: 'packIncomplete' })
    );
  });

  it('never changes the state it was given', () => {
    const before = play([...open100, won('b')]);
    const copy = structuredClone(before);
    reduce(before, judge(false), makeContext());
    expect(before).toEqual(copy);
  });
});

describe('the language of the TV', () => {
  const russian: Action = { type: 'setTvLanguage', language: 'ru' };

  it('starts as English', () => {
    expect(initialState.tvLanguage).toBe('en');
  });

  it.each<[string, Action[]]>([
    ['lobby', []],
    ['board', [start('a')]],
    ['question', [...open100, won('b')]],
    ['roundEnd', [start('a'), { type: 'endRound' }]],
    ['finished', [start('a'), { type: 'finish' }]],
  ])('changes alone, at: %s', (phase, actions) => {
    const state = play(actions);
    expect(state.phase).toBe(phase);
    expect(reduce(state, russian, makeContext())).toEqual({
      ...state,
      tvLanguage: 'ru',
    });
  });

  it('is the same state when already set', () => {
    const state = play([russian]);
    expect(reduce(state, russian, makeContext())).toBe(state);
  });
});

describe('the warm-up', () => {
  const warmUp: Action = { type: 'warmUp' };
  const wonWarmUp = [warmUp, openBuzzer, won('b')];

  it('opens one question for nothing, with a closed buzzer', () => {
    const state = play([warmUp]);
    expect(state.phase).toBe('question');
    expect(state.question).toEqual({
      cell: null,
      price: 0,
      answered: [],
      opening: null,
      winner: null,
      revealed: false,
    });
    expect(state.used).toEqual([]);
  });

  it.each([true, false])(
    'judged %s, changes no score, chooser or last winner',
    (correct) => {
      const state = play([...wonWarmUp, judge(correct)]);
      expect(state).toMatchObject({
        scores: {},
        chooser: null,
        lastCorrect: null,
      });
    }
  );

  it('wrong opens the buzzer again for the others', () => {
    const state = play([...wonWarmUp, judge(false)]);
    expect(['a', 'b', 'c'].map((seat) => mayPress(state, seat))).toEqual([
      true,
      false,
      true,
    ]);
  });

  it('returns to the lobby as it was, and the game can start', () => {
    const over = [...wonWarmUp, judge(true), backToBoard];
    expect(play(over)).toEqual(initialState);
    expect(play([...over, warmUp]).phase).toBe('question');
    expect(play([...over, start('a')])).toMatchObject({
      phase: 'board',
      chooser: 'a',
      used: [],
      scores: { a: 0, b: 0, c: 0 },
    });
  });

  it('keeps the chooser empty when a player is removed', () => {
    const state = play([...wonWarmUp, { type: 'removeSeat', seatId: 'b' }]);
    expect(state.chooser).toBeNull();
    expect(state.question?.opening?.id).toBe('o2');
  });

  it.each<[string, Action[]]>([
    ['after the start', [start('a'), warmUp]],
    ['during the warm-up', [warmUp, warmUp]],
    ['and then a start before the lobby', [warmUp, start('a')]],
    ['and then the end of a round', [warmUp, { type: 'endRound' }]],
    ['and then the end of the game', [warmUp, { type: 'finish' }]],
    ['and then the lobby before the answer', [warmUp, backToBoard]],
  ])('is refused %s', (_name, actions) =>
    expect(() => play(actions)).toThrow(
      expect.objectContaining({ code: 'notNow' })
    )
  );
});

describe('the last winner', () => {
  const slow = (on: boolean): Action => ({ type: 'setSlowLastWinner', on });
  const bWasRight = [...open100, won('b'), judge(true)];

  it('is who gave the last right answer', () => {
    expect(play(bWasRight).lastCorrect).toBe('b');
    const next = [...bWasRight, backToBoard, open(0, 1), openBuzzer];
    expect(play([...next, won('c', 'o2'), judge(false)]).lastCorrect).toBe('b');
    expect(play([...next, nobodyKnows]).lastCorrect).toBe('b');
    expect(play([...next, won('c', 'o2'), judge(true)]).lastCorrect).toBe('c');
  });

  it('is not changed by a new chooser', () =>
    expect(
      play([...bWasRight, { type: 'setChooser', seatId: 'a' }]).lastCorrect
    ).toBe('b'));

  it('is slowed only while the switch is on', () => {
    expect(slowedSeat(play(bWasRight))).toBeNull();
    expect(slowedSeat(play([...bWasRight, slow(true)]))).toBe('b');
    expect(
      slowedSeat(play([...bWasRight, slow(true), slow(false)]))
    ).toBeNull();
    expect(slowedSeat(play([slow(true), start('a')]))).toBeNull();
  });

  it('is the same state when the switch is already so', () => {
    const on = play([slow(true)]);
    expect(reduce(on, slow(true), makeContext())).toBe(on);
    expect(reduce(initialState, slow(false), makeContext())).toBe(initialState);
  });

  it('nobody is slowed in a game saved before the switch existed', () => {
    const { slowLastWinner, lastCorrect, ...old } = play(open100);
    expect([slowLastWinner, lastCorrect]).toEqual([false, null]);
    expect(slowedSeat(old)).toBeNull();
    expect(reduce(old, slow(false), makeContext())).toBe(old);
    const on = reduce(old, slow(true), makeContext());
    const judged = [won('b'), judge(true)].reduce(
      (state, action) => reduce(state, action, makeContext()),
      on
    );
    expect(slowedSeat(judged)).toBe('b');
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

describe('a clip in a question', () => {
  /** 100 has a clip on both sides, 200 on the question only. */
  const playClips = (actions: Action[]): GameState => {
    const content = makePack();
    const [first, second] = content.rounds[0].themes[0].cells;
    Object.assign(first, { clip: { id: 'c1' }, answerClip: { id: 'c2' } });
    Object.assign(second, { clip: { id: 'c3' } });
    const ctx = { ...makeContext(), content };
    return actions.reduce(
      (state, action) => reduce(state, action, ctx),
      initialState
    );
  };
  const started = (startId: string): Action => ({
    type: 'clipStarted',
    startId,
  });
  const play100 = [start('a'), open(0, 0)];
  const playing = [...play100, started('o1')];

  it('plays from the moment the cell opens, with the buzzer closed', () => {
    expect(playClips(play100).question).toMatchObject({
      clip: { startId: 'o1', playing: true },
      opening: null,
    });
    expect(play([start('a'), open(0, 0)]).question).not.toHaveProperty('clip');
  });

  it('opens the buzzer when it starts on the TV, once', () => {
    const state = playClips(playing);
    expect(state.question?.opening).toEqual({ id: 'o2', openedAt: 1000 });
    const again = reduce(state, started('o1') as HostAction, makeContext());
    expect(again).toBe(state);
  });

  it.each([
    ['another start', play100, 'old'],
    ['no question', [start('a')], 'o1'],
    ['a question without a clip', [start('a'), open(1, 0)], 'o1'],
    ['a buzzer the host has opened', [...play100, openBuzzer], 'o1'],
    ['the clip of a shown answer', [...play100, nobodyKnows], 'o2'],
  ])('a report about %s changes nothing', (_, actions, startId) => {
    const state = playClips(actions);
    expect(reduce(state, started(startId) as HostAction, makeContext())).toBe(
      state
    );
  });

  it('is paused and played by the host, and stays the same start', () => {
    const paused = playClips([...playing, { type: 'pauseClip' }]);
    expect(paused.question?.clip).toEqual({ startId: 'o1', playing: false });
    expect(reduce(paused, { type: 'pauseClip' }, makeContext())).toBe(paused);
    const resumed = reduce(paused, { type: 'playClip' }, makeContext());
    expect(resumed.question?.clip).toEqual({ startId: 'o1', playing: true });
    expect(resumed.question?.opening).toEqual(paused.question?.opening);
  });

  it('from the start is a new start that plays, and keeps the buzzer', () => {
    const state = playClips([
      ...playing,
      { type: 'pauseClip' },
      { type: 'restartClip' },
    ]);
    expect(state.question?.clip).toEqual({ startId: 'o3', playing: true });
    expect(state.question?.opening?.id).toBe('o2');
  });

  it('goes on after "Wrong" as the same start', () => {
    const state = playClips([...playing, won('b', 'o2'), judge(false)]);
    expect(state.question?.clip).toEqual({ startId: 'o1', playing: true });
  });

  it.each([
    ['Correct', [won('b', 'o2'), judge(true)]],
    ['Nobody knows', [nobodyKnows]],
  ])("%s starts the answer's clip", (_, actions) => {
    const state = playClips([...playing, ...actions]);
    expect(state.question).toMatchObject({
      revealed: true,
      clip: { startId: 'o3', playing: true },
    });
  });

  it("stops with the answer when the answer has none, and can't be played", () => {
    const state = playClips([start('a'), open(0, 1), nobodyKnows]);
    expect(state.question?.revealed).toBe(true);
    expect(state.question).not.toHaveProperty('clip');
    for (const type of ['playClip', 'pauseClip', 'restartClip'] as const) {
      expect(() => reduce(state, { type }, makeContext())).toThrow(
        expect.objectContaining({ code: 'notNow' })
      );
    }
  });
});

describe('special cells', () => {
  /** 100 and 200 of the first theme are special; 100 of the second is not. */
  const playSpecial = (
    cells: Partial<PackCell>[],
    actions: Action[],
    from: GameState = initialState
  ): GameState => {
    const content = makePack();
    cells.forEach((cell, at) =>
      Object.assign(content.rounds[0].themes[0].cells[at], cell)
    );
    const ctx = { ...makeContext(), content };
    return actions.reduce((state, action) => reduce(state, action, ctx), from);
  };
  const showQuestion: Action = { type: 'showQuestion' };
  const gift = (give: boolean): Action => ({ type: 'giveGift', give });
  const remove = (seatId: string): Action => ({ type: 'removeSeat', seatId });
  const asked = [start('a'), open(0, 0), showQuestion, openBuzzer];

  it('show the surprise first, and then the question', () => {
    const cells = [{ type: 'thief' as const }];
    const surprise = playSpecial(cells, [start('a'), open(0, 0)]);
    expect(surprise.question).toMatchObject({ special: 'thief', intro: true });
    const shown = playSpecial(cells, [showQuestion], surprise);
    expect(shown.question).toMatchObject({ special: 'thief', revealed: false });
    expect(shown.question).not.toHaveProperty('intro');
  });

  it('start the clip with the question, not with the surprise', () => {
    const cells = [{ type: 'double' as const, clip: { id: 'c1' } }];
    const surprise = playSpecial(cells, [start('a'), open(0, 0)]);
    expect(surprise.question).not.toHaveProperty('clip');
    const shown = playSpecial(cells, [showQuestion], surprise);
    expect(shown.question?.clip).toEqual({ startId: 'o1', playing: true });
  });

  it.each<[string, Action]>([
    ['the buzzer', openBuzzer],
    ['the answer', nobodyKnows],
    ['a judgement', judge(true)],
    ['the board', backToBoard],
    ['a gift', gift(true)],
  ])('refuse %s during the surprise', (_, action) => {
    for (const type of ['double', 'thief', 'bonus'] as const)
      expect(() =>
        playSpecial([{ type }], [start('a'), open(0, 0), action])
      ).toThrow(expect.objectContaining({ code: 'notNow' }));
  });

  it('refuse to show a question twice, or one without a surprise', () => {
    for (const actions of [
      [...asked, showQuestion],
      [start('a'), open(1, 0), showQuestion],
      [start('a'), showQuestion],
    ])
      expect(() => playSpecial([{ type: 'double' }], actions)).toThrow(
        expect.objectContaining({ code: 'notNow' })
      );
  });

  it('can be left by ending the round', () => {
    const actions: Action[] = [start('a'), open(0, 0), { type: 'endRound' }];
    expect(playSpecial([{ type: 'bonus' }], actions).phase).toBe('roundEnd');
  });

  it('a double one counts double, right and wrong', () => {
    const cells = [{ type: 'double' as const }];
    const wrong = playSpecial(cells, [...asked, won('b'), judge(false)]);
    expect(wrong.scores.b).toBe(-200);
    const right = playSpecial(cells, [won('c', 'o2'), judge(true)], wrong);
    expect(right.scores).toEqual({ a: 0, b: -200, c: 200 });
    expect(right.chooser).toBe('c');
  });

  describe('the thief', () => {
    const cells = [{ type: 'thief' as const }];
    const scored = [start('a'), score('b', 300), score('c', 500)];
    const steal = [open(0, 0), showQuestion, openBuzzer];
    const played = (...actions: Action[]) =>
      playSpecial(cells, [...scored, ...steal, ...actions]);

    it('takes a right answer’s price from the leader', () => {
      const state = played(won('a'), judge(true));
      expect(state.scores).toEqual({ a: 100, b: 300, c: 400 });
      expect(state.question).toMatchObject({ robbed: 'c', revealed: true });
      expect(state.chooser).toBe('a');
    });

    it('takes from the second when the leader was right', () => {
      const state = played(won('c'), judge(true));
      expect(state.scores).toEqual({ a: 0, b: 200, c: 600 });
    });

    it('leaves the leader alone after a wrong answer', () => {
      const state = played(won('a'), judge(false));
      expect(state.scores).toEqual({ a: -100, b: 300, c: 500 });
      expect(state.question).not.toHaveProperty('robbed');
    });

    it('takes from the first to join when scores are equal, below 0 too', () => {
      const state = playSpecial(cells, [
        start('a'),
        ...steal,
        won('a'),
        judge(true),
      ]);
      expect(state.scores).toEqual({ a: 100, b: -100, c: 0 });
    });

    it('never takes from a removed player, or from nobody', () => {
      const two = played(remove('c'), won('a'), judge(true));
      expect(two.scores).toMatchObject({ a: 100, b: 200, c: 500 });
      const alone = played(remove('b'), remove('c'), won('a'), judge(true));
      expect(alone.scores).toEqual({ a: 100, b: 300, c: 500 });
      expect(alone.question).not.toHaveProperty('robbed');
    });
  });

  describe('the gift', () => {
    const cells = [
      { type: 'bonus' as const, points: -300, answer: '' },
      { type: 'bonus' as const, clip: { id: 'c1' } },
    ];
    const opened = [start('b'), open(0, 0), showQuestion];

    it('brings the chooser its points, less than 0 too, and they stay', () => {
      const state = playSpecial(cells, [...opened, gift(true)]);
      expect(state.scores).toEqual({ a: 0, b: -300, c: 0 });
      expect(state).toMatchObject({ chooser: 'b', lastCorrect: null });
      expect(state.question).toMatchObject({
        revealed: true,
        gift: { seatId: 'b', points: -300 },
      });
      expect(playSpecial(cells, [backToBoard], state).phase).toBe('board');
    });

    it('brings its price when the pack names no points', () => {
      const actions = [start('b'), open(0, 1), showQuestion, gift(true)];
      expect(playSpecial(cells, actions).scores.b).toBe(200);
    });

    it('may bring nothing', () => {
      const state = playSpecial(cells, [...opened, gift(false)]);
      expect(state.scores).toEqual({ a: 0, b: 0, c: 0 });
      expect(state.question?.gift).toEqual({ seatId: 'b', points: 0 });
    });

    it('goes to the new chooser when the old one was removed', () => {
      const actions = [...opened, remove('b'), gift(true)];
      expect(playSpecial(cells, actions).scores).toMatchObject({
        a: -300,
        b: 0,
      });
      const nobody = [remove('a'), remove('c'), remove('b'), gift(true)];
      const state = playSpecial(cells, [...opened, ...nobody]);
      expect(state.question?.revealed).toBe(true);
      expect(state.question).not.toHaveProperty('gift');
    });

    it('has no buzzer, not even when its clip starts', () => {
      const state = playSpecial(cells, [start('b'), open(0, 1), showQuestion]);
      expect(state.question?.clip?.startId).toBe('o1');
      const started: Action = { type: 'clipStarted', startId: 'o1' };
      expect(playSpecial(cells, [started], state)).toBe(state);
      for (const action of [openBuzzer, nobodyKnows])
        expect(() => playSpecial(cells, [action], state)).toThrow(
          expect.objectContaining({ code: 'notNow' })
        );
    });

    it('is given once, and only where there is one', () => {
      for (const actions of [
        [...opened, gift(true), gift(true)],
        [start('b'), open(1, 0), gift(true)],
      ])
        expect(() => playSpecial(cells, actions)).toThrow(
          expect.objectContaining({ code: 'notNow' })
        );
    });
  });

  describe('the question from the bag', () => {
    const cells = [
      { type: 'cat' as const, clip: { id: 'c1' } },
      { type: 'cat' as const },
    ];
    const opened = [start('a'), open(0, 0)];
    const give = (seatId: string, price = 100): Action => ({
      type: 'giveQuestion',
      seatId,
      price,
    });
    const refused = (code: SvoyakErrorCode, ...actions: Action[]) =>
      expect(() => playSpecial(cells, actions)).toThrow(
        expect.objectContaining({ code })
      );

    it('goes to one player, for the price the host has set', () => {
      const state = playSpecial(cells, [...opened, give('b', 300)]);
      expect(state.question).toMatchObject({
        answerer: 'b',
        price: 300,
        opening: null,
        winner: null,
        clip: { startId: 'o1', playing: true },
      });
      expect(state.question).not.toHaveProperty('intro');
      expect(['a', 'b', 'c'].some((seat) => mayPress(state, seat))).toBe(false);
    });

    it('right brings the price and the choice, but no later start', () => {
      const state = playSpecial(cells, [
        ...opened,
        give('b', 300),
        judge(true),
      ]);
      expect(state.scores).toEqual({ a: 0, b: 300, c: 0 });
      expect(state).toMatchObject({ chooser: 'b', lastCorrect: null });
      expect(state.question?.revealed).toBe(true);
    });

    it('wrong costs the price and shows the answer at once', () => {
      const state = playSpecial(cells, [
        ...opened,
        give('b', 300),
        judge(false),
      ]);
      expect(state.scores).toEqual({ a: 0, b: -300, c: 0 });
      expect(state.chooser).toBe('a');
      expect(state.question).toMatchObject({ revealed: true, opening: null });
    });

    it('never goes to the chooser, unless nobody else is left', () => {
      refused('notNow', ...opened, give('a'));
      const alone = [...opened, remove('b'), remove('c')];
      expect(receiversOf(playSpecial(cells, alone), ['a', 'b', 'c'])).toEqual([
        'a',
      ]);
      const state = playSpecial(cells, [...alone, give('a'), judge(true)]);
      expect(state.scores.a).toBe(100);
    });

    it('can be given only during its surprise, once, to a player', () => {
      const surprise = playSpecial(cells, opened);
      expect(receiversOf(surprise, ['a', 'b', 'c'])).toEqual(['b', 'c']);
      const given = playSpecial(cells, [give('b')], surprise);
      expect(receiversOf(given, ['a', 'b', 'c'])).toEqual([]);
      refused('notNow', ...opened, showQuestion);
      refused('notNow', ...opened, give('b'), give('c'));
      refused('notNow', start('a'), open(1, 0), give('b'));
      refused('notNow', start('a'), give('b'));
      refused('notFound', ...opened, give('z'));
      refused('notFound', ...opened, remove('b'), give('b'));
      for (const price of [0, -100, 1.5, 100_001])
        refused('notNow', ...opened, give('b', price));
    });

    it('has no buzzer, not even when its clip starts', () => {
      const state = playSpecial(cells, [...opened, give('b')]);
      const started: Action = { type: 'clipStarted', startId: 'o1' };
      expect(playSpecial(cells, [started], state)).toBe(state);
      refused('notNow', ...opened, give('b'), openBuzzer);
      refused('notNow', ...opened, give('b'), nobodyKnows);
      refused('notNow', ...opened, give('b'), judge(false), judge(true));
    });

    it('comes back to the host when its player is removed', () => {
      const actions = [...opened, give('b', 300), remove('b')];
      const state = playSpecial(cells, actions);
      expect(state.question).toMatchObject({ intro: true, price: 100 });
      expect(state.question).not.toHaveProperty('answerer');
      expect(state.question).not.toHaveProperty('clip');
      expect(playSpecial(cells, [give('c')], state).question?.answerer).toBe(
        'c'
      );
      const over = playSpecial(cells, [
        ...opened,
        give('b'),
        judge(false),
        remove('b'),
      ]);
      expect(over.question?.revealed).toBe(true);
    });

    it('stays where it is when somebody else is removed', () => {
      const actions = [...opened, give('b'), remove('c'), remove('a')];
      const state = playSpecial(cells, actions);
      expect(state.question?.answerer).toBe('b');
      expect(state.chooser).toBe('b');
    });
  });

  describe('the swap and the turned score', () => {
    const cells = [{ type: 'swap' as const }, { type: 'flip' as const }];
    const change = (seatId: string): Action => ({
      type: 'changeScores',
      seatId,
    });
    /** b has won the press; a has 300, b −100 and c 0. */
    const wonIn = (cell: number, ...actions: Action[]) =>
      playSpecial(cells, [
        start('a'),
        score('a', 300),
        score('b', -100),
        open(0, cell),
        showQuestion,
        openBuzzer,
        won('b'),
        ...actions,
      ]);
    const ids = ['a', 'b', 'c'];

    it('a swap gives each the other’s score, and no price', () => {
      const state = wonIn(0, change('a'));
      expect(state.scores).toEqual({ a: -100, b: 300, c: 0 });
      expect(state).toMatchObject({ chooser: 'b', lastCorrect: 'b' });
      expect(state.question).toMatchObject({
        revealed: true,
        winner: null,
        changedBy: 'b',
        changed: [
          { seatId: 'b', from: -100, to: 300 },
          { seatId: 'a', from: 300, to: -100 },
        ],
      });
    });

    it.each([
      ['a', { a: -300, b: -100, c: 0 }],
      ['b', { a: 300, b: 100, c: 0 }],
    ])('turns over the score of %s only', (seatId, scores) => {
      const state = wonIn(1, change(seatId));
      expect(state.scores).toEqual(scores);
      expect(state.chooser).toBe('b');
      expect(state.question?.changed).toHaveLength(1);
    });

    it.each([0, 1])('may bring the price instead: cell %i', (cell) => {
      const price = (cell + 1) * 100;
      const state = wonIn(cell, judge(true));
      expect(state.scores).toEqual({ a: 300, b: price - 100, c: 0 });
      expect(state.question).not.toHaveProperty('changed');
    });

    it.each([0, 1])('costs the price when wrong: cell %i', (cell) => {
      const price = (cell + 1) * 100;
      const state = wonIn(cell, judge(false));
      expect(state.scores).toEqual({ a: 300, b: -100 - price, c: 0 });
      expect(state.question?.opening?.id).toBe('o2');
    });

    it('offers only players whose score would change', () => {
      expect(targetsOf(wonIn(0), ids)).toEqual(['a', 'c']);
      expect(targetsOf(wonIn(1), ids)).toEqual(['a', 'b']);
      expect(targetsOf(wonIn(0, score('c', -100)), ids)).toEqual(['a']);
      expect(targetsOf(wonIn(0, remove('a')), ids)).toEqual(['c']);
      expect(targetsOf(wonIn(0, change('a')), ids)).toEqual([]);
      expect(targetsOf(play([...open100, won('b')]), ids)).toEqual([]);
    });

    it.each<[string, () => GameState, SvoyakErrorCode]>([
      ['with themselves', () => wonIn(0, change('b')), 'notNow'],
      ['a score of 0', () => wonIn(1, change('c')), 'notNow'],
      [
        'a removed player',
        () => wonIn(0, remove('a'), change('a')),
        'notFound',
      ],
      ['an unknown player', () => wonIn(0, change('x')), 'notFound'],
      ['twice', () => wonIn(0, change('a'), change('a')), 'notNow'],
      ['after wrong', () => wonIn(0, judge(false), change('a')), 'notNow'],
      [
        'in a normal cell',
        () => play([...open100, won('b'), score('a', 300), change('a')]),
        'notNow',
      ],
    ])('refuses to change scores: %s', (_, act, code) => {
      expect(act).toThrow(expect.objectContaining({ code }));
    });
  });

  describe('the leaky dam', () => {
    const cells = [{ price: 500, type: 'melt' as const }];
    const pressed = (seatId: string, reactionMs: number, openingId = 'o1') =>
      ({ type: 'pressWon', openingId, seatId, reactionMs }) as const;

    it('starts at its whole price', () => {
      expect(playSpecial(cells, asked).question).toMatchObject({
        price: 500,
        melt: { full: 500, ms: 0 },
      });
    });

    it.each([
      [4999, 500],
      [5000, 400],
      [60_000, 100],
    ])('after %i ms it is worth %i, right or wrong', (ms, price) => {
      const state = playSpecial(cells, [...asked, pressed('b', ms)]);
      expect(state.question?.price).toBe(price);
      expect(playSpecial(cells, [judge(true)], state).scores.b).toBe(price);
      expect(playSpecial(cells, [judge(false)], state).scores.b).toBe(-price);
    });

    it('goes on from where it stopped, never back up', () => {
      const wrong = playSpecial(cells, [
        ...asked,
        pressed('b', 6000),
        judge(false),
      ]);
      expect(wrong.question).toMatchObject({
        price: 400,
        melt: { full: 500, ms: 6000 },
      });
      const next = playSpecial(cells, [pressed('c', 4500, 'o2')], wrong);
      expect(next.question?.price).toBe(300);
      expect(playSpecial(cells, [judge(true)], next).scores).toEqual({
        a: 0,
        b: -400,
        c: 300,
      });
    });

    it.each([
      // The buzzer opened at 1000; an honest phone may be a little behind
      [4000, 1000 + 6500, 500],
      [1000, 1000 + 20_000, 200],
      [80, 1000 + 60_000, 100],
      [12_000, 1000 + 12_000, 300],
    ])('a time of %i ms that arrives at %i is worth %i', (ms, at, price) => {
      const press = { ...pressed('b', ms), arrivedAt: at };
      const state = playSpecial(cells, [...asked, press]);
      expect(state.question?.price).toBe(price);
      expect(state.question?.winner?.reactionMs).toBe(ms);
    });

    it('stays low when the last one who could press is removed', () => {
      const content = makePack();
      Object.assign(content.rounds[0].themes[0].cells[0], cells[0]);
      const state = playSpecial(cells, [
        ...asked,
        pressed('b', 6000),
        judge(false),
        remove('a'),
      ]);
      const ctx = { ...makeContext(), content, now: 1000 + 9500 };
      const over = reduce(state, { type: 'removeSeat', seatId: 'c' }, ctx);
      expect(over.question).toMatchObject({ price: 200, revealed: true });
    });

    it('goes on also after its winner was removed', () => {
      const state = playSpecial(cells, [
        ...asked,
        pressed('b', 6000),
        remove('b'),
      ]);
      expect(state.question).toMatchObject({
        price: 400,
        winner: null,
        opening: { id: 'o2' },
      });
    });

    it('keeps the price everybody saw when nobody knows', () => {
      const content = makePack();
      Object.assign(content.rounds[0].themes[0].cells[0], cells[0]);
      const state = playSpecial(cells, asked);
      const ctx = { ...makeContext(), content, now: 1000 + 11_000 };
      const over = reduce(state, nobodyKnows as HostAction, ctx);
      expect(over.question).toMatchObject({ price: 300, revealed: true });
      expect(over.scores).toEqual({ a: 0, b: 0, c: 0 });
    });
  });
});

describe('a round without minus', () => {
  const playFree = (
    actions: Action[],
    cell: Partial<PackCell> = {}
  ): GameState => {
    const content = makePack(2);
    content.rounds[0].noMinus = true;
    Object.assign(content.rounds[0].themes[0].cells[0], cell);
    const ctx = { ...makeContext(), content };
    return actions.reduce(
      (state, action) => reduce(state, action, ctx),
      initialState
    );
  };
  const zero = { a: 0, b: 0, c: 0 };

  it('takes nothing for a wrong answer, and goes on as usual', () => {
    const state = playFree([...open100, won('b'), judge(false)]);
    expect(state.scores).toEqual(zero);
    expect(mayPress(state, 'b')).toBe(false);
    expect(mayPress(state, 'c')).toBe(true);
    const right = playFree([...open100, won('b'), judge(true)]);
    expect(right.scores.b).toBe(100);
  });

  it.each(['double', 'thief', 'melt'] as const)(
    'takes nothing in a %s cell either',
    (type) => {
      const show: Action = { type: 'showQuestion' };
      const asked = [start('a'), open(0, 0), show, openBuzzer];
      const state = playFree([...asked, won('b'), judge(false)], { type });
      expect(state.scores).toEqual(zero);
    }
  );

  it('takes nothing for a question from the bag', () => {
    const given: Action = { type: 'giveQuestion', seatId: 'b', price: 100 };
    const state = playFree([start('a'), open(0, 0), given, judge(false)], {
      type: 'cat',
    });
    expect(state.scores).toEqual(zero);
    expect(state.question?.revealed).toBe(true);
  });

  it('still counts a gift with minus points', () => {
    const state = playFree(
      [
        start('a'),
        open(0, 0),
        { type: 'showQuestion' },
        { type: 'giveGift', give: true },
      ],
      { type: 'bonus', points: -300 }
    );
    expect(state.scores.a).toBe(-300);
  });

  it('is over with its round', () => {
    const state = playFree([
      start('a'),
      { type: 'endRound' },
      { type: 'nextRound' },
      open(0, 0),
      openBuzzer,
      won('b'),
      judge(false),
    ]);
    expect(state.scores.b).toBe(-100);
  });
});

describe('random surprises', () => {
  const contentWith = (...surprises: (number | undefined)[]) => {
    const content = makePack(surprises.length);
    surprises.forEach((count, round) =>
      Object.assign(content.rounds[round], { surprises: count })
    );
    return content;
  };
  const startWith = (
    content: ReturnType<typeof makePack>,
    random?: () => number
  ) => reduce(initialState, start('a'), { ...makeContext(), content, random });

  it('are drawn at the start for every round, as many as it asks for', () => {
    const { surprises = {} } = startWith(contentWith(2, undefined, 4));
    const rounds = Object.keys(surprises).map((key) => key.split('.')[0]);
    expect(rounds.sort()).toEqual(['0', '0', '2', '2', '2', '2']);
    for (const type of Object.values(surprises))
      expect(RANDOM_TYPES).toContain(type);
  });

  it('are never a gift, or a cell that changes scores', () => {
    expect(RANDOM_TYPES).toEqual(['cat', 'double', 'melt', 'thief']);
  });

  it('take normal cells only', () => {
    const content = contentWith(3);
    content.rounds[0].themes[0].cells[0].type = 'flip';
    for (const random of [() => 0, () => 0.999]) {
      const { surprises } = startWith(content, random);
      expect(Object.keys(surprises ?? {}).sort()).toEqual([
        '0.0.1',
        '0.1.0',
        '0.1.1',
      ]);
    }
  });

  it('are drawn anew by each start, in another cell and of another type', () => {
    const [first, last] = [() => 0, () => 0.999].map((random) =>
      startWith(contentWith(1), random)
    );
    expect(first.surprises).toEqual({ '0.0.0': 'cat' });
    expect(last.surprises).toEqual({ '0.1.1': 'thief' });
    expect(initialState).not.toHaveProperty('surprises');
  });

  it('open as special cells, in their own round only', () => {
    const ctx = { ...makeContext(), content: contentWith(0, 1) };
    const at = (...actions: Action[]) =>
      actions.reduce<GameState>((state, action) => reduce(state, action, ctx), {
        ...startWith(ctx.content),
        surprises: { '1.0.0': 'double' },
      });
    expect(at(open(0, 0)).question).not.toHaveProperty('special');
    const second = at({ type: 'endRound' }, { type: 'nextRound' }, open(0, 0));
    expect(second.question).toMatchObject({
      special: 'double',
      intro: true,
      price: 200,
    });
  });

  it('leave the state as it was without any', () => {
    expect(startWith(contentWith(0, undefined))).not.toHaveProperty(
      'surprises'
    );
  });
});
