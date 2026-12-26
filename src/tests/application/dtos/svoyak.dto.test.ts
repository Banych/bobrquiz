import { describe, expect, it } from 'vitest';
import type { HostAction } from '@application/dtos/svoyak.dto';
import {
  ActRequestSchema,
  ChangeSeatRequestSchema,
  HostActionSchema,
  JoinRequestSchema,
  PressRequestSchema,
  PublicViewSchema,
  RemoteViewSchema,
  TvViewSchema,
  WriteAnswerRequestSchema,
} from '@application/dtos/svoyak.dto';

const publicView = {
  gameId: 'g1',
  version: 3,
  joinCode: 'ABCD',
  tvLanguage: 'ru',
  phase: 'question',
  roundName: 'Round 1',
  roundNumber: 1,
  roundCount: 1,
  noMinus: false,
  surprises: 3,
  board: [{ theme: 'Бобры', cells: [{ price: 100, used: true }] }],
  seats: [{ id: 'lena', name: 'Лена', score: -100, tested: true, color: 0 }],
  chooser: null,
  question: {
    theme: 'Бобры',
    price: 100,
    openingId: 'o1',
    mayPress: [],
    winner: { seatId: 'lena', reactionMs: 310 },
    revealed: false,
    warmUp: false,
    slowed: null,
    special: null,
    intro: false,
    answerer: null,
    leak: { full: 500, ms: 6000, openMs: 0 },
    robbed: null,
    gift: null,
    changed: [{ seatId: 'lena', from: -100, to: 100 }],
    changedBy: 'lena',
    writing: { askId: 'w1', open: true },
    right: ['lena'],
  },
};

describe('svoyak view schemas', () => {
  it('accepts a public view with a negative score and no chooser', () => {
    expect(PublicViewSchema.parse(publicView)).toEqual(publicView);
  });

  it.each([
    ['an unknown phase', { phase: 'paused' }],
    ['an unknown language', { tvLanguage: 'de' }],
    ['a missing version', { version: undefined }],
    ['a question without its opening', { question: { theme: 'Бобры' } }],
  ])('refuses %s', (_, over) => {
    expect(PublicViewSchema.safeParse({ ...publicView, ...over }).success).toBe(
      false
    );
  });

  it('drops a cell type that slipped into a public view', () => {
    const board = [
      { theme: 'Бобры', cells: [{ price: 100, used: true, type: 'cat' }] },
    ];
    expect(PublicViewSchema.parse({ ...publicView, board })).toEqual(
      publicView
    );
  });

  it('needs the public part in the TV and remote views', () => {
    const texts = { questionText: null, answer: null, clip: null };
    const tv = {
      ...texts,
      answerLink: null,
      wroteCount: 0,
      written: [],
      loadAhead: [],
    };
    const remote = {
      ...texts,
      note: null,
      presses: [],
      canUndo: false,
      moving: [],
      slowLastWinner: false,
      hasAnswerLink: false,
      giftPoints: null,
      receivers: [],
      targets: [],
      wroteCount: 0,
      answers: [],
    };
    expect(TvViewSchema.safeParse(tv).success).toBe(false);
    expect(RemoteViewSchema.safeParse(remote).success).toBe(false);
    expect(TvViewSchema.safeParse({ ...tv, public: publicView }).success).toBe(
      true
    );
    expect(
      RemoteViewSchema.safeParse({ ...remote, public: publicView }).success
    ).toBe(true);
  });
});

/** One of each: a new action fails the type check until it is added here. */
const ACTIONS: { [T in HostAction['type']]: Extract<HostAction, { type: T }> } =
  {
    start: { type: 'start', chooser: 's1' },
    openCell: { type: 'openCell', theme: 0, cell: 2 },
    warmUp: { type: 'warmUp' },
    setSlowLastWinner: { type: 'setSlowLastWinner', on: true },
    showQuestion: { type: 'showQuestion' },
    giveQuestion: { type: 'giveQuestion', seatId: 's1', price: 300 },
    openBuzzer: { type: 'openBuzzer' },
    judge: { type: 'judge', correct: false },
    changeScores: { type: 'changeScores', seatId: 's1' },
    giveGift: { type: 'giveGift', give: true },
    openWriting: { type: 'openWriting' },
    closeWriting: { type: 'closeWriting' },
    confirmWriting: { type: 'confirmWriting', correct: ['s1', 's2'] },
    nobodyKnows: { type: 'nobodyKnows' },
    backToBoard: { type: 'backToBoard' },
    playClip: { type: 'playClip' },
    pauseClip: { type: 'pauseClip' },
    restartClip: { type: 'restartClip' },
    clipStarted: { type: 'clipStarted', startId: 'c1' },
    setChooser: { type: 'setChooser', seatId: 's1' },
    setScore: { type: 'setScore', seatId: 's1', score: -1_000_000 },
    removeSeat: { type: 'removeSeat', seatId: 's1' },
    setTvLanguage: { type: 'setTvLanguage', language: 'ru' },
    endRound: { type: 'endRound' },
    nextRound: { type: 'nextRound' },
    finish: { type: 'finish' },
  };

describe('HostActionSchema', () => {
  it.each(Object.values(ACTIONS))('accepts $type', (action) => {
    expect(HostActionSchema.parse(action)).toEqual(action);
  });

  it.each([
    ['the winner, which only the server names', { type: 'pressWon' }],
    ['a score above a million', { ...ACTIONS.setScore, score: 1_000_001 }],
    [
      'a score below minus a million',
      { ...ACTIONS.setScore, score: -1_000_001 },
    ],
    ['changed scores of nobody', { type: 'changeScores' }],
    ['right answers of nobody', { type: 'confirmWriting' }],
    [
      'more right answers than seats',
      { type: 'confirmWriting', correct: Array(101).fill('s1') },
    ],
    ['a gift that is neither given nor not', { type: 'giveGift' }],
    ['points the remote names', { ...ACTIONS.giveGift, give: 500 }],
    ['a question for nobody', { type: 'giveQuestion', price: 300 }],
    ['a question for nothing', { ...ACTIONS.giveQuestion, price: 0 }],
    ['a price that is too high', { ...ACTIONS.giveQuestion, price: 100_001 }],
    ['half a point of a price', { ...ACTIONS.giveQuestion, price: 1.5 }],
    ['half a point', { ...ACTIONS.setScore, score: 0.5 }],
    ['a negative cell', { ...ACTIONS.openCell, cell: -1 }],
    ['an unknown language', { ...ACTIONS.setTvLanguage, language: 'de' }],
    ['a start without a chooser', { type: 'start' }],
    ['a started clip without its start', { type: 'clipStarted' }],
    ['a switch that is neither', { type: 'setSlowLastWinner', on: 'yes' }],
    ['a very long seat id', { ...ACTIONS.removeSeat, seatId: 'x'.repeat(65) }],
  ])('refuses %s', (_, action) => {
    expect(HostActionSchema.safeParse(action).success).toBe(false);
  });
});

describe('WriteAnswerRequestSchema', () => {
  const read = (answer: unknown) =>
    WriteAnswerRequestSchema.safeParse({ askId: 'w1', answer });

  it.each([
    ['  Плотины ', 'Плотины'],
    ['', ''],
    ['a\nb\u{0}c', 'a b c'],
    ['\u{202e}ab', 'ab'],
    ['x'.repeat(200), 'x'.repeat(200)],
  ])('reads %j as %j', (answer, stored) =>
    expect(read(answer).data).toEqual({ askId: 'w1', answer: stored })
  );

  it.each([undefined, null, 5, 'x'.repeat(201)])('refuses %j', (answer) =>
    expect(read(answer).success).toBe(false)
  );
});

describe('ChangeSeatRequestSchema', () => {
  it('takes one change at a time', () => {
    expect(ChangeSeatRequestSchema.parse({ name: ' Аня ' })).toEqual({
      name: 'Аня',
    });
    expect(ChangeSeatRequestSchema.parse({ moveOpen: true })).toEqual({
      moveOpen: true,
    });
  });

  it.each([
    {},
    { name: '  ' },
    { name: 'x'.repeat(41) },
    { name: 'A\x00B' },
    { name: '\u{202e}ашиМ' },
    { moveOpen: 'yes' },
    { name: 'Аня', moveOpen: true },
    { tokenHash: 'mine' },
  ])('refuses %j', (body) =>
    expect(ChangeSeatRequestSchema.safeParse(body).success).toBe(false)
  );
});

describe('request schemas', () => {
  it('an action needs the version it is based on', () => {
    const action = ACTIONS.finish;
    expect(ActRequestSchema.safeParse({ from: 3, action }).success).toBe(true);
    expect(ActRequestSchema.safeParse({ action }).success).toBe(false);
    expect(ActRequestSchema.safeParse({ from: 1.5, action }).success).toBe(
      false
    );
  });

  it('a join code is trimmed and upper-cased, a name trimmed', () => {
    expect(
      JoinRequestSchema.parse({ joinCode: ' ab2d ', name: ' Аня ' })
    ).toEqual({ joinCode: 'AB2D', name: 'Аня' });
  });

  it.each(['Аня', 'Ann Lee', "O'Neil №2", 'Миша 🦫', '👩\u{200d}🚀', 'Лена\n'])(
    'accepts the name %j',
    (name) => {
      const joined = JoinRequestSchema.parse({ joinCode: 'ABCD', name });
      expect(joined.name).toBe(name.trim());
    }
  );

  it.each(['\x00', '\n', '\x1b', '\x7f', '\x85'])(
    'refuses the control character %j in a code, a name and an id',
    (character) => {
      const text = `A${character}B`;
      const refused = [
        JoinRequestSchema.safeParse({ joinCode: text, name: 'Аня' }),
        JoinRequestSchema.safeParse({ joinCode: 'ABCD', name: text }),
        PressRequestSchema.safeParse({
          seatId: text,
          openingId: null,
          reactionMs: 0,
        }),
        PressRequestSchema.safeParse({
          seatId: 's1',
          openingId: text,
          reactionMs: 0,
        }),
        HostActionSchema.safeParse({ ...ACTIONS.setChooser, seatId: text }),
      ];
      expect(refused.map(({ success }) => success)).toEqual(
        Array(5).fill(false)
      );
    }
  );

  it.each(['\u{202e}ашиМ', 'Ми\u{2066}ша', '\u{200b}', '\u{200d} \u{2060}'])(
    'refuses the name %j, which would not show as typed',
    (name) => {
      const input = { joinCode: 'ABCD', name };
      expect(JoinRequestSchema.safeParse(input).success).toBe(false);
    }
  );

  it.each([
    [0, true],
    [600_000, true],
    [600_001, false],
    [-1, false],
    [1.5, false],
    ['300', false],
  ])('a reaction of %j: accepted is %s', (reactionMs, accepted) => {
    const press = { seatId: 's1', openingId: null, reactionMs };
    expect(PressRequestSchema.safeParse(press).success).toBe(accepted);
  });
});
