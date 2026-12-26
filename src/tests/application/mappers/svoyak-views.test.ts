import { describe, expect, it } from 'vitest';
import {
  PublicViewSchema,
  RemoteViewSchema,
  TvViewSchema,
} from '@application/dtos/svoyak.dto';
import {
  toPublicView,
  toRemoteView,
  toTvView,
} from '@application/mappers/svoyak-views';
import type { RoundClip } from '@application/dtos/svoyak-clip.dto';
import type {
  GameRecord,
  SeatRecord,
} from '@domain/repositories/svoyak-repository';
import type { Press } from '@domain/svoyak/buzzer';
import type {
  CellType,
  PackCell,
  PackContent,
  SupergameTheme,
} from '@domain/svoyak/pack';
import {
  initialState,
  reduce,
  type GameState,
  type HostAction,
  type SystemAction,
} from '@domain/svoyak/state';
import { makePack } from '../../domain/svoyak/fixtures';

const SPECIAL: CellType[] = [
  'cat',
  'bonus',
  'double',
  'thief',
  'all',
  'melt',
  'swap',
  'flip',
];

/** `Required`: a field added to the pack later must be marked here too. */
const markedCell = (
  price: number,
  type: CellType,
  place: string
): Required<PackCell> => ({
  price,
  type,
  question: `Q-${place}`,
  answer: `A-${place}`,
  note: `N-${place}`,
  points: 777,
  checked: true,
  clip: { id: `C-${place}` },
  answerClip: { id: `D-${place}` },
  answerLink: { url: `L-${place}` },
});

const MARKED_SUPERGAME_THEME: Required<SupergameTheme> = {
  name: 'S-9-9-9',
  question: 'Q-9-9-9',
  answer: 'A-9-9-9',
  clip: { id: 'C-9-9-9' },
  answerClip: { id: 'D-9-9-9' },
  answerLink: { url: 'L-9-9-9' },
};

/** Every hidden text is a marker that ends in "round-theme-cell". */
const markedContent = (): PackContent => {
  const pack = makePack(2);
  return {
    title: 'T-title',
    rounds: pack.rounds.map((round, r) => ({
      ...round,
      themes: round.themes.map((theme, t) => ({
        ...theme,
        cells: theme.cells.map(({ price }, c) =>
          markedCell(
            price,
            SPECIAL[(r * 4 + t * 2 + c) % SPECIAL.length],
            `${r}-${t}-${c}`
          )
        ),
      })),
    })),
    supergame: { themes: [MARKED_SUPERGAME_THEME] },
  };
};

/** The files of round 1, as the service finds them: by cell, not by address. */
const CLIPS: RoundClip[] = ['0-0-0', '0-0-1', '0-1-0', '0-1-1'].flatMap(
  (place) => [
    { id: `C-${place}`, kind: 'sound', url: `https://files/C-${place}.mp3` },
    { id: `D-${place}`, kind: 'video', url: `https://files/D-${place}.mp4` },
  ]
);

const makeSeat = (id: string, name: string, tested = false): SeatRecord => ({
  id,
  gameId: 'g1',
  name,
  tokenHash: `secret-hash-${id}`,
  moveOpen: false,
  tested,
  startScore: 0,
});

const SEATS = [
  makeSeat('misha', 'Миша', true),
  makeSeat('lena', 'Лена'),
  makeSeat('anya', 'Аня'),
];

const makeGame = (
  state: GameState,
  over: Partial<GameRecord> = {}
): GameRecord => ({
  id: 'g1',
  packId: 'secret-pack',
  ownerId: 'secret-owner',
  joinCode: 'ABCD',
  content: markedContent(),
  state,
  version: 7,
  canUndo: false,
  now: 5000,
  ...over,
});

/** Normal cells, each with a clip on both sides. */
const packWithClips = (): PackContent => {
  const pack = makePack(2);
  const cells = pack.rounds.flatMap(({ themes }) =>
    themes.flatMap((theme) => theme.cells)
  );
  for (const cell of cells) {
    Object.assign(cell, { clip: { id: 'c' }, answerClip: { id: 'd' } });
  }
  return pack;
};

/** Plays with a normal pack: the rules refuse the rest at the start for now. */
const play = (
  from: GameState,
  ...actions: (HostAction | SystemAction)[]
): GameState =>
  actions.reduce((state, action) => {
    const { answered = [], winner: judged = null } = state.question ?? {};
    const openings = answered.length + (judged ? 1 : 0);
    return reduce(state, action, {
      content: action.type === 'start' ? makePack(2) : packWithClips(),
      seatIds: SEATS.map(({ id }) => id),
      now: 1000,
      newId: () => `opening-${openings + 1}`,
    });
  }, from);

const lenaWins = (openingId: string): SystemAction => ({
  type: 'pressWon',
  openingId,
  seatId: 'lena',
  reactionMs: 310,
});

const lobby = initialState;
const board = play(lobby, { type: 'start', chooser: 'misha' });
const question = play(board, { type: 'openCell', theme: 0, cell: 1 });
const buzzer = play(question, { type: 'openBuzzer' });
const winner = play(buzzer, lenaWins('opening-1'));
const reopened = play(winner, { type: 'judge', correct: false });
const revealed = play(winner, { type: 'judge', correct: true });
const roundEnd = play(revealed, { type: 'endRound' });
const finished = play(roundEnd, { type: 'finish' });

const PHASES: [name: string, state: GameState][] = [
  ['lobby', lobby],
  ['board', board],
  ['open question', question],
  ['open buzzer', buzzer],
  ['winner', winner],
  ['buzzer open again', reopened],
  ['revealed', revealed],
  ['round end', roundEnd],
  ['finished', finished],
];

const press = (
  seatId: string,
  reactionMs: number,
  arrivedAt: number
): Press => ({
  id: `press-${seatId}`,
  seatId,
  reactionMs,
  arrivedAt,
});

/** Hidden texts of the pack that the view contains. */
const markersIn = (view: object): string[] =>
  JSON.stringify(view).match(/[A-Z]-(\d-\d-\d|title)/g) ?? [];

describe.each(PHASES)('what each view leaves out: %s', (_, state) => {
  const game = makeGame(state);
  const isOpen = state.question !== null;
  const isRevealed = state.question?.revealed === true;

  it('the public view holds nothing of the pack but names and prices', () => {
    expect(markersIn(toPublicView(game, SEATS))).toEqual([]);
  });

  it('the TV gets the open question, and its answer once revealed', () => {
    const { loadAhead: _files, ...view } = toTvView(game, SEATS, CLIPS);
    expect(markersIn(view)).toEqual([
      ...(isOpen ? ['Q-0-0-1'] : []),
      ...(isRevealed ? ['A-0-0-1', 'D-0-0-1'] : []),
      ...(isOpen && !isRevealed ? ['C-0-0-1'] : []),
    ]);
  });

  it('the remote gets all texts of the open question only', () => {
    expect(markersIn(toRemoteView(game, SEATS, [], CLIPS))).toEqual(
      isOpen
        ? ['Q-0-0-1', 'A-0-0-1', 'N-0-0-1', `${isRevealed ? 'D' : 'C'}-0-0-1`]
        : []
    );
  });

  it('no view tells a cell type, its points, the owner or a token', () => {
    const views = [
      toPublicView(game, SEATS),
      toTvView(game, SEATS, CLIPS),
      toRemoteView(game, SEATS, [], CLIPS),
    ];
    for (const view of views) {
      expect(JSON.stringify(view)).not.toMatch(
        /"type"|"points"|777|"(cat|bonus|double|thief|all|melt|swap|flip)"|secret/
      );
    }
  });

  it('the schemas describe the views completely', () => {
    const views = [
      [PublicViewSchema, toPublicView(game, SEATS)],
      [TvViewSchema, toTvView(game, SEATS, CLIPS)],
      [
        RemoteViewSchema,
        toRemoteView(game, SEATS, [press('lena', 310, 1310)], CLIPS),
      ],
    ] as const;
    for (const [schema, view] of views) {
      expect(schema.parse(view)).toEqual(view);
    }
  });
});

describe('toPublicView', () => {
  it('describes the lobby without a board', () => {
    expect(toPublicView(makeGame(lobby), SEATS)).toEqual({
      gameId: 'g1',
      version: 7,
      joinCode: 'ABCD',
      tvLanguage: 'en',
      phase: 'lobby',
      roundName: 'Round 1',
      roundNumber: 1,
      roundCount: 2,
      noMinus: false,
      surprises: 0,
      board: [],
      seats: [
        { id: 'misha', name: 'Миша', score: 0, tested: true, color: 0 },
        { id: 'lena', name: 'Лена', score: 0, tested: false, color: 1 },
        { id: 'anya', name: 'Аня', score: 0, tested: false, color: 2 },
      ],
      chooser: null,
      question: null,
    });
  });

  it('tells the language of the TV', () => {
    const state: GameState = { ...board, tvLanguage: 'ru' };
    expect(toPublicView(makeGame(state), SEATS).tvLanguage).toBe('ru');
  });

  it('has no round name when the pack has no rounds yet', () => {
    const content = { title: 'Empty', rounds: [] };
    const view = toPublicView(makeGame(lobby, { content }), []);
    expect(view).toMatchObject({ roundName: null, roundCount: 0, board: [] });
  });

  it.each(PHASES.slice(2))('shows the used cell on the board: %s', (_, state) =>
    expect(toPublicView(makeGame(state), SEATS).board).toEqual([
      {
        theme: 'Бобры',
        cells: [
          { price: 100, used: false },
          { price: 200, used: true },
        ],
      },
      {
        theme: 'Еда',
        cells: [
          { price: 100, used: false },
          { price: 200, used: false },
        ],
      },
    ])
  );

  it('shows the second round with a fresh board', () => {
    const second = play(roundEnd, { type: 'nextRound' });
    const view = toPublicView(makeGame(second), SEATS);
    expect(view).toMatchObject({ roundName: 'Round 2', roundNumber: 2 });
    expect(
      view.board.flatMap(({ cells }) => cells).some(({ used }) => used)
    ).toBe(false);
  });

  it('has no opening until the buzzer opens', () => {
    expect(toPublicView(makeGame(question), SEATS).question).toEqual({
      theme: 'Бобры',
      price: 200,
      openingId: null,
      mayPress: [],
      winner: null,
      revealed: false,
      warmUp: false,
      slowed: null,
      special: null,
      intro: false,
      answerer: null,
      leak: null,
      robbed: null,
      gift: null,
      changed: [],
      changedBy: null,
      writing: null,
      right: [],
    });
  });

  it('lets every seat press when the buzzer opens', () => {
    expect(toPublicView(makeGame(buzzer), SEATS).question).toMatchObject({
      openingId: 'opening-1',
      mayPress: ['misha', 'lena', 'anya'],
    });
  });

  it('keeps the opening while its winner is judged, and nobody may press', () => {
    expect(toPublicView(makeGame(winner), SEATS).question).toMatchObject({
      openingId: 'opening-1',
      mayPress: [],
      winner: { seatId: 'lena', reactionMs: 310 },
    });
  });

  it('leaves out the seat that answered wrongly when it opens again', () => {
    const view = toPublicView(makeGame(reopened), SEATS);
    expect(view.question).toMatchObject({
      openingId: 'opening-2',
      mayPress: ['misha', 'anya'],
      winner: null,
    });
    expect(view.seats[1].score).toBe(-200);
  });

  it('closes the opening once revealed', () => {
    expect(toPublicView(makeGame(revealed), SEATS)).toMatchObject({
      chooser: 'lena',
      question: { openingId: null, mayPress: [], winner: null, revealed: true },
    });
  });

  it('leaves out removed seats', () => {
    const state = play(buzzer, { type: 'removeSeat', seatId: 'lena' });
    const view = toPublicView(makeGame(state), SEATS);
    expect(view.seats.map(({ id }) => id)).toEqual(['misha', 'anya']);
    expect(view.question?.mayPress).toEqual(['misha', 'anya']);
    // Anya keeps her colour when somebody before her goes
    expect(view.seats.map(({ color }) => color)).toEqual([0, 2]);
  });

  it('works when everyone was removed', () => {
    const state = play(
      board,
      ...SEATS.map(({ id }) => ({ type: 'removeSeat' as const, seatId: id }))
    );
    expect(toPublicView(makeGame(state), SEATS)).toMatchObject({
      phase: 'board',
      seats: [],
      chooser: null,
    });
  });
});

describe('the warm-up', () => {
  const opened = play(lobby, { type: 'warmUp' }, { type: 'openBuzzer' });
  const won = play(opened, lenaWins('opening-1'));
  const over = play(won, { type: 'judge', correct: true });

  it.each([
    ['open', opened],
    ['won', won],
    ['revealed', over],
  ])('tells nothing of round 1: %s', (_, state) => {
    const game = makeGame(state);
    const publicView = toPublicView(game, SEATS);
    expect(publicView).toMatchObject({
      phase: 'question',
      board: [],
      chooser: null,
      question: { theme: null, price: 0, warmUp: true },
    });
    const views = [
      publicView,
      toTvView(game, SEATS, []),
      toRemoteView(game, SEATS, [], []),
    ];
    for (const view of views) {
      expect(markersIn(view)).toEqual([]);
      expect(JSON.stringify(view)).not.toMatch(/Бобры|Еда|100|200/);
    }
    expect(toTvView(game, SEATS, [])).toMatchObject({
      questionText: null,
      answer: null,
    });
    expect(PublicViewSchema.parse(publicView)).toEqual(publicView);
  });
});

describe('the slowed last winner', () => {
  const next = play(
    revealed,
    { type: 'setSlowLastWinner', on: true },
    { type: 'backToBoard' },
    { type: 'openCell', theme: 0, cell: 0 }
  );

  it('is named in the question, and the switch only to the host', () => {
    const game = makeGame(next);
    const view = toPublicView(game, SEATS);
    expect(view.question?.slowed).toBe('lena');
    expect(toRemoteView(game, SEATS, [], CLIPS).slowLastWinner).toBe(true);
    expect(JSON.stringify(view)).not.toMatch(/slowLastWinner|lastCorrect/);
  });

  it('is nobody with the switch off, or in a game saved before it', () => {
    const { slowLastWinner, lastCorrect, ...old } = next;
    expect([slowLastWinner, lastCorrect]).toEqual([true, 'lena']);
    const off = play(next, { type: 'setSlowLastWinner', on: false });
    for (const state of [off, old]) {
      const game = makeGame(state);
      expect(toPublicView(game, SEATS).question?.slowed).toBeNull();
      expect(toRemoteView(game, SEATS, [], CLIPS).slowLastWinner).toBe(false);
    }
  });
});

describe('toTvView', () => {
  it('adds the open question to the public view', () => {
    const game = makeGame(winner);
    expect(toTvView(game, SEATS, CLIPS)).toEqual({
      public: toPublicView(game, SEATS),
      questionText: 'Q-0-0-1',
      answer: null,
      clip: {
        startId: 'opening-1',
        playing: true,
        file: { kind: 'sound', url: 'https://files/C-0-0-1.mp3' },
      },
      answerLink: null,
      wroteCount: 0,
      written: [],
      loadAhead: expect.any(Array),
    });
  });

  it('lists the files to load ahead by address, once each', () => {
    const twice = [...CLIPS, CLIPS[0]].reverse();
    expect(toTvView(makeGame(board), SEATS, twice).loadAhead).toEqual(
      ['C', 'D'].flatMap((side) =>
        ['0-0-0', '0-0-1', '0-1-0', '0-1-1'].map(
          (place) => `https://files/${side}-${place}.mp${side === 'C' ? 3 : 4}`
        )
      )
    );
  });

  it('keeps that list the same through a question', () => {
    const [before, during, after] = [board, question, revealed].map(
      (state) => toTvView(makeGame(state), SEATS, CLIPS).loadAhead
    );
    expect(during).toEqual(before);
    expect(after).toEqual(before);
  });
});

describe('the open clip', () => {
  const content = packWithClips();
  content.rounds[0].themes[0].cells[1].clip = { id: 'C-0-0-1', from: 3, to: 9 };

  it('has the seconds to play, and whether the host paused it', () => {
    const paused = play(question, { type: 'pauseClip' });
    const game = makeGame(paused, { content });
    const clip = {
      startId: 'opening-1',
      playing: false,
      from: 3,
      to: 9,
      file: { kind: 'sound', url: 'https://files/C-0-0-1.mp3' },
    };
    const views = [
      toTvView(game, SEATS, CLIPS),
      toRemoteView(game, SEATS, [], CLIPS),
    ];
    for (const view of views) expect(view.clip).toEqual(clip);
    expect(TvViewSchema.parse(views[0])).toEqual(views[0]);
  });

  it('has no file when that was deleted from the pack', () => {
    const game = makeGame(question, { content });
    const view = toTvView(game, SEATS, []);
    expect(view.clip).toMatchObject({ startId: 'opening-1', file: null });
    expect(TvViewSchema.parse(view)).toEqual(view);
  });

  it('is nothing the phones hear of', () => {
    const game = makeGame(question, { content });
    expect(JSON.stringify(toPublicView(game, SEATS))).not.toMatch(
      /clip|startId|https/i
    );
  });
});

describe('the link of an answer', () => {
  const link = { url: 'https://youtu.be/x', from: 3, to: 9 };
  const content = makePack(2);
  content.rounds[0].themes[0].cells[1].answerLink = link;

  it.each(PHASES)('reaches the TV only with the answer: %s', (_, state) => {
    const game = makeGame(state, { content });
    const view = toTvView(game, SEATS, []);
    expect(view.answerLink).toEqual(state.question?.revealed ? link : null);
    expect(TvViewSchema.parse(view)).toEqual(view);
    expect(JSON.stringify(toPublicView(game, SEATS))).not.toMatch(
      /https|link/i
    );
  });

  it('is hidden again by an undo', () => {
    const shown = toTvView(makeGame(revealed, { content }), SEATS, []);
    const undone = toTvView(makeGame(winner, { content }), SEATS, []);
    expect([shown.answerLink, undone.answerLink]).toEqual([link, null]);
  });

  it('is only announced to the remote', () => {
    const [open, over] = [question, board].map((state) =>
      toRemoteView(makeGame(state, { content }), SEATS, [], [])
    );
    expect([open.hasAnswerLink, over.hasAnswerLink]).toEqual([true, false]);
    expect(JSON.stringify(open)).not.toContain('https');
  });

  it('gives way to the clip of the answer', () => {
    const both = makePack(2);
    Object.assign(both.rounds[0].themes[0].cells[1], {
      answerLink: link,
      answerClip: { id: 'd' },
    });
    const game = makeGame(revealed, { content: both });
    expect(toTvView(game, SEATS, []).answerLink).toBeNull();
    expect(toRemoteView(game, SEATS, [], []).hasAnswerLink).toBe(false);
  });
});

describe('a special cell', () => {
  const content = markedContent();
  // 0-0-0 is a gift for 777, 0-0-1 costs double; the others keep their marks
  content.rounds[0].themes[0].cells[0].type = 'bonus';
  content.rounds[0].themes[0].cells[1].type = 'double';
  const act = (from: GameState, ...actions: HostAction[]): GameState =>
    actions.reduce(
      (state, action) =>
        reduce(state, action, {
          content,
          seatIds: SEATS.map(({ id }) => id),
          now: 1000,
          newId: () => 'start-1',
        }),
      from
    );
  const viewsOf = (state: GameState) => {
    const game = makeGame(state, { content });
    return {
      open: toPublicView(game, SEATS),
      tv: toTvView(game, SEATS, CLIPS),
      remote: toRemoteView(game, SEATS, [], CLIPS),
    };
  };
  const surprise = act(board, { type: 'openCell', theme: 0, cell: 1 });
  const gift = act(
    board,
    { type: 'openCell', theme: 0, cell: 0 },
    { type: 'showQuestion' }
  );

  it('is not marked on the board, before or after it was opened', () => {
    for (const state of [board, surprise, gift]) {
      const { open } = viewsOf(state);
      expect(JSON.stringify(open.board)).not.toMatch(
        /special|"type"|bonus|double/
      );
    }
    expect(JSON.stringify(viewsOf(board))).not.toMatch(/bonus|double|777/);
  });

  it('tells its kind once open, and the question to the remote only', () => {
    const { open, tv, remote } = viewsOf(surprise);
    expect(open.question).toMatchObject({
      special: 'double',
      intro: true,
      price: 400,
    });
    expect(markersIn({ ...tv, loadAhead: [] })).toEqual([]);
    expect(tv.clip).toBeNull();
    expect(remote).toMatchObject({ questionText: 'Q-0-0-1', giftPoints: null });
  });

  it('gives the TV the question and its clip after the surprise', () => {
    const { open, tv } = viewsOf(act(surprise, { type: 'showQuestion' }));
    expect(open.question).toMatchObject({ special: 'double', intro: false });
    expect(markersIn({ ...tv, loadAhead: [] })).toEqual(['Q-0-0-1', 'C-0-0-1']);
  });

  it('tells what a gift brings to the remote, and to all once given', () => {
    const { open, tv, remote } = viewsOf(gift);
    expect(remote.giftPoints).toBe(777);
    expect(JSON.stringify([open, tv])).not.toContain('777');
    const given = viewsOf(act(gift, { type: 'giveGift', give: true }));
    expect(given.open.question?.gift).toEqual({
      seatId: 'misha',
      points: 777,
    });
    expect(TvViewSchema.parse(given.tv)).toEqual(given.tv);
    expect(RemoteViewSchema.parse(given.remote)).toEqual(given.remote);
  });
});

describe('an answer from everybody', () => {
  const content = makePack();
  Object.assign(content.rounds[0].themes[0].cells[0], {
    type: 'all',
    answer: 'Плотины',
  });
  const entries = [
    { seatId: 'lena', answer: ' плотины' },
    { seatId: 'misha', answer: 'TYPED-WRONG' },
    { seatId: 'anya', answer: '' },
    { seatId: 'gone', answer: 'TYPED-GONE' },
  ];
  const seats = [...SEATS, makeSeat('gone', 'Гость')];
  const act = (from: GameState, ...actions: HostAction[]): GameState =>
    actions.reduce(
      (state, action) =>
        reduce(state, action, {
          content,
          seatIds: seats.map(({ id }) => id),
          now: 1000,
          newId: () => 'ask-1',
          entries,
        }),
      from
    );
  const viewsOf = (state: GameState) => {
    const game = makeGame(state, { content });
    return {
      open: toPublicView(game, seats),
      tv: toTvView(game, seats, [], entries),
      remote: toRemoteView(game, seats, [], [], entries),
    };
  };
  const asked = act(
    { ...board, removed: ['gone'] },
    { type: 'openCell', theme: 0, cell: 0 },
    { type: 'showQuestion' }
  );
  const writing = act(asked, { type: 'openWriting' });
  const closed = act(writing, { type: 'closeWriting' });
  const confirmed = act(closed, { type: 'confirmWriting', correct: ['lena'] });

  it('tells everybody when to type, and only how many have', () => {
    expect(viewsOf(asked).open.question?.writing).toBeNull();
    const { open, tv, remote } = viewsOf(writing);
    expect(open.question).toMatchObject({
      writing: { askId: 'ask-1', open: true },
      right: [],
      openingId: null,
      mayPress: [],
    });
    expect([tv.wroteCount, remote.wroteCount]).toEqual([2, 2]);
    expect(remote.answers).toEqual([]);
  });

  it('shows typed answers to nobody before the close, then to the remote', () => {
    const before = viewsOf(writing);
    const after = viewsOf(closed);
    const hidden = [
      before.open,
      before.tv,
      before.remote,
      after.open,
      after.tv,
    ];
    expect(JSON.stringify(hidden)).not.toMatch(/TYPED| плотины/);
    expect(after.remote.answers).toEqual([
      { seatId: 'misha', answer: 'TYPED-WRONG', matches: false },
      { seatId: 'lena', answer: ' плотины', matches: true },
      { seatId: 'anya', answer: '', matches: false },
    ]);
    expect(after.open.question?.writing?.open).toBe(false);
  });

  it('gives the TV the answers once confirmed, and the phones who was right', () => {
    const { open, tv, remote } = viewsOf(confirmed);
    expect(tv.written).toEqual([
      { seatId: 'misha', answer: 'TYPED-WRONG', correct: false },
      { seatId: 'lena', answer: ' плотины', correct: true },
      { seatId: 'anya', answer: '', correct: false },
    ]);
    expect(tv.answer).toBe('Плотины');
    expect(open.question?.right).toEqual(['lena']);
    expect(JSON.stringify(open)).not.toContain('TYPED');
    expect(remote).toMatchObject({ answers: [], wroteCount: 0 });
  });

  it('is described completely by the schemas', () => {
    for (const state of [writing, closed, confirmed]) {
      const { open, tv, remote } = viewsOf(state);
      expect(PublicViewSchema.parse(open)).toEqual(open);
      expect(TvViewSchema.parse(tv)).toEqual(tv);
      expect(RemoteViewSchema.parse(remote)).toEqual(remote);
    }
  });
});

describe('cells that change their price, and rounds without minus', () => {
  const content = makePack(2);
  content.rounds[1].noMinus = true;
  content.rounds[0].themes[0].cells[0].type = 'cat';
  Object.assign(content.rounds[0].themes[0].cells[1], {
    type: 'melt',
    price: 500,
  });
  const act = (
    from: GameState,
    ...actions: (HostAction | SystemAction)[]
  ): GameState =>
    actions.reduce(
      (state, action) =>
        reduce(state, action, {
          content,
          seatIds: SEATS.map(({ id }) => id),
          now: 1000,
          newId: () => 'opening-1',
        }),
      from
    );
  const open = (state: GameState, now = 1000) =>
    toPublicView(makeGame(state, { content, now }), SEATS);
  const receivers = (state: GameState) =>
    toRemoteView(makeGame(state, { content }), SEATS, [], []).receivers;

  it('tells the remote who may get a question from the bag', () => {
    const surprise = act(board, { type: 'openCell', theme: 0, cell: 0 });
    expect(receivers(board)).toEqual([]);
    expect(receivers(surprise)).toEqual(['lena', 'anya']);
    const given = act(surprise, {
      type: 'giveQuestion',
      seatId: 'anya',
      price: 700,
    });
    expect(receivers(given)).toEqual([]);
    const view = open(given);
    expect(view.question).toMatchObject({
      special: 'cat',
      answerer: 'anya',
      price: 700,
      openingId: null,
      mayPress: [],
      leak: null,
    });
    expect(PublicViewSchema.parse(view)).toEqual(view);
  });

  it('tells how long the price has been falling, until a press', () => {
    const buzzing = act(
      board,
      { type: 'openCell', theme: 0, cell: 1 },
      { type: 'showQuestion' },
      { type: 'openBuzzer' }
    );
    const leak = { full: 500, ms: 0 };
    expect(open(buzzing, 8000).question?.leak).toEqual({
      ...leak,
      openMs: 7000,
    });
    expect(open(buzzing, 900).question?.leak?.openMs).toBe(0);
    const won = act(buzzing, { ...lenaWins('opening-1'), reactionMs: 6000 });
    const view = open(won, 60_000);
    expect(view.question).toMatchObject({
      price: 400,
      leak: { full: 500, ms: 6000, openMs: 0 },
    });
    expect(PublicViewSchema.parse(view)).toEqual(view);
  });

  it('says that a round has no minus only while it is played', () => {
    const second = act(board, { type: 'endRound' }, { type: 'nextRound' });
    expect([open(board).noMinus, open(second).noMinus]).toEqual([false, true]);
    const first = { ...content, rounds: [content.rounds[1]] };
    const waiting = makeGame(lobby, { content: first });
    expect(toPublicView(waiting, SEATS).noMinus).toBe(false);
  });
});

describe('changed scores and random surprises', () => {
  const act = (
    content: PackContent,
    from: GameState,
    ...actions: (HostAction | SystemAction)[]
  ): GameState =>
    actions.reduce(
      (state, action) =>
        reduce(state, action, {
          content,
          seatIds: SEATS.map(({ id }) => id),
          now: 1000,
          newId: () => 'opening-1',
        }),
      from
    );

  it('tells the remote alone whose score may change, and all what did', () => {
    const content = makePack(2);
    content.rounds[0].themes[0].cells[0].type = 'swap';
    const won = act(
      content,
      board,
      { type: 'setScore', seatId: 'misha', score: 300 },
      { type: 'openCell', theme: 0, cell: 0 },
      { type: 'showQuestion' },
      { type: 'openBuzzer' },
      lenaWins('opening-1')
    );
    const remote = toRemoteView(makeGame(won, { content }), SEATS, [], []);
    expect(remote.targets).toEqual(['misha']);
    expect(remote.public.question?.changed).toEqual([]);
    expect(remote.public).not.toHaveProperty('targets');
    const over = act(content, won, { type: 'changeScores', seatId: 'misha' });
    const view = toRemoteView(makeGame(over, { content }), SEATS, [], []);
    expect(view.targets).toEqual([]);
    expect(view.public.question?.changed).toEqual([
      { seatId: 'lena', from: 0, to: 300 },
      { seatId: 'misha', from: 300, to: 0 },
    ]);
    expect(view.public.question?.changedBy).toBe('lena');
    expect(RemoteViewSchema.parse(view)).toEqual(view);
  });

  it('tells how many cells hide a surprise, but never which', () => {
    const content = makePack(2);
    content.rounds[0].surprises = 2;
    const started = act(content, lobby, { type: 'start', chooser: 'misha' });
    const keys = Object.keys(started.surprises ?? {});
    expect(keys).toHaveLength(2);
    const game = makeGame(started, { content });
    const views = [
      toPublicView(game, SEATS),
      toTvView(game, SEATS, []),
      toRemoteView(game, SEATS, [], []),
    ];
    expect(views[0]).toMatchObject({ surprises: 2 });
    for (const view of views)
      expect(JSON.stringify(view)).not.toMatch(
        /cat|double|melt|thief|\d\.\d\.\d/
      );
    const waiting = makeGame(lobby, { content });
    expect(toPublicView(waiting, SEATS).surprises).toBe(0);
  });
});

describe('toRemoteView', () => {
  it('has no note when the cell has none', () => {
    const game = makeGame(question, { content: makePack(2) });
    expect(toRemoteView(game, SEATS, [], CLIPS)).toEqual({
      public: toPublicView(game, SEATS),
      questionText: 'Question for 200',
      answer: 'Answer for 200',
      note: null,
      presses: [],
      canUndo: false,
      moving: [],
      slowLastWinner: false,
      clip: null,
      hasAnswerLink: false,
      giftPoints: null,
      receivers: [],
      targets: [],
      wroteCount: 0,
      answers: [],
    });
  });

  it('names the seats that wait for a new phone, for the host only', () => {
    const seats = SEATS.map((seat) => ({
      ...seat,
      moveOpen: seat.id !== 'lena',
    }));
    const game = makeGame({ ...board, removed: ['anya'] });
    expect(toRemoteView(game, seats, [], CLIPS).moving).toEqual(['misha']);
    expect(JSON.stringify(toPublicView(game, seats))).not.toMatch(/mov/i);
  });

  it('takes canUndo from the game', () => {
    const game = makeGame(board, { canUndo: true });
    expect(toRemoteView(game, SEATS, [], CLIPS).canUndo).toBe(true);
  });

  it('sorts presses by reaction, late ones last', () => {
    const presses = [
      press('anya', 250, 1800),
      press('misha', 430, 1350),
      press('lena', 310, 1360),
    ];
    expect(
      toRemoteView(makeGame(winner), SEATS, presses, CLIPS).presses
    ).toEqual([
      { seatId: 'lena', reactionMs: 310, late: false },
      { seatId: 'misha', reactionMs: 430, late: false },
      { seatId: 'anya', reactionMs: 250, late: true },
    ]);
  });

  it('marks a press that would beat the winner already named as late', () => {
    const presses = [press('anya', 250, 1500), press('lena', 310, 1360)];
    expect(
      toRemoteView(makeGame(winner), SEATS, presses, CLIPS).presses
    ).toEqual([
      { seatId: 'lena', reactionMs: 310, late: false },
      { seatId: 'anya', reactionMs: 250, late: true },
    ]);
  });

  it('ignores the press of a removed seat, also for who is late', () => {
    const state = play(buzzer, { type: 'removeSeat', seatId: 'misha' });
    const presses = [press('misha', 200, 1000), press('lena', 310, 1450)];
    expect(
      toRemoteView(makeGame(state), SEATS, presses, CLIPS).presses
    ).toEqual([{ seatId: 'lena', reactionMs: 310, late: false }]);
  });
});
