import { describe, expect, it } from 'vitest';
import {
  describeProblem,
  meltedPrice,
  packProblems,
  packWarnings,
  PLAYABLE_TYPES,
  type CellType,
  type PackCell,
  type PackProblem,
} from '@domain/svoyak/pack';
import { makeCell, makePack } from './fixtures';

const packWith = (cell: Partial<PackCell>) => {
  const pack = makePack();
  pack.rounds[0].themes[0].cells = [makeCell(300, cell)];
  return pack;
};

const inRound = { round: { index: 0, label: 'Round 1' } };
const inTheme = { ...inRound, theme: { index: 0, label: 'Бобры' } };

describe('packProblems', () => {
  it('finds nothing in a complete pack', () => {
    expect(packProblems(makePack(2))).toEqual([]);
  });

  it('lets a question and an answer have a clip', () => {
    const clips = { clip: { id: 'c' }, answerClip: { id: 'a', from: 1 } };
    expect(packProblems(packWith(clips))).toEqual([]);
  });

  it.each<[Partial<PackCell>, Partial<PackProblem>]>([
    [{ question: '' }, { code: 'questionMissing' }],
    [{ question: '  ' }, { code: 'questionMissing' }],
    [{ answer: '' }, { code: 'answerMissing' }],
    [{ type: 'all' }, { code: 'notSupportedYet', detail: 'all' }],
  ])('names the cell for %o', (cell, problem) => {
    expect(packProblems(packWith(cell))).toEqual([
      { place: { ...inTheme, cell: { index: 0, label: '300' } }, ...problem },
    ]);
  });

  it('does not ask for the answer of a bonus cell', () => {
    expect(packProblems(packWith({ type: 'bonus', answer: '' }))).toEqual([]);
    expect(packProblems(packWith({ type: 'bonus', question: '' }))).toEqual([
      expect.objectContaining({ code: 'questionMissing' }),
    ]);
  });

  it.each(PLAYABLE_TYPES)('lets a %s cell be played', (type) =>
    expect(packProblems(packWith({ type }))).toEqual([])
  );

  it.each(['all'] as const)('does not know yet how to play a %s cell', (type) =>
    expect(packProblems(packWith({ type }))).toEqual([
      expect.objectContaining({ code: 'notSupportedYet', detail: type }),
    ])
  );

  it.each([0, -100, 10.5, 100_001])('refuses the price %d', (price) => {
    expect(packProblems(packWith({ price }))).toEqual([
      {
        place: { ...inTheme, cell: { index: 0 } },
        code: 'badPrice',
        limit: 100_000,
      },
    ]);
  });

  it('lets a round have no minus, and a surprise in each normal cell', () => {
    const pack = makePack();
    Object.assign(pack.rounds[0], { noMinus: true, surprises: 4 });
    expect(packProblems(pack)).toEqual([]);
    pack.rounds[0].themes[0].cells[0].type = 'double';
    expect(packProblems(pack)).toEqual([
      { place: inRound, code: 'tooMany', detail: 'surprises', limit: 3 },
    ]);
    pack.rounds[0].surprises = 0;
    expect(packProblems(pack)).toEqual([]);
  });

  it('needs at least one round, theme and cell', () => {
    expect(packProblems({ title: 'Empty', rounds: [] })).toEqual([
      { place: {}, code: 'none', detail: 'rounds' },
    ]);
    const noThemes = makePack();
    noThemes.rounds[0].themes = [];
    expect(packProblems(noThemes)).toEqual([
      { place: inRound, code: 'none', detail: 'themes' },
    ]);
    const noCells = makePack();
    noCells.rounds[0].themes[1].cells = [];
    expect(packProblems(noCells)).toEqual([
      {
        place: { ...inRound, theme: { index: 1, label: 'Еда' } },
        code: 'none',
        detail: 'cells',
      },
    ]);
  });

  it('refuses more than 20 rounds, 8 themes or 8 cells', () => {
    expect(packProblems(makePack(20))).toEqual([]);
    expect(packProblems(makePack(21))).toEqual([
      { place: {}, code: 'tooMany', detail: 'rounds', limit: 20 },
    ]);

    const wide = makePack();
    wide.rounds[0].themes = Array.from({ length: 9 }, () => ({
      name: 'Еда',
      cells: [makeCell(100)],
    }));
    expect(packProblems(wide)).toEqual([
      { place: inRound, code: 'tooMany', detail: 'themes', limit: 8 },
    ]);

    const long = makePack();
    long.rounds[0].themes[0].cells = Array.from({ length: 9 }, () =>
      makeCell(100)
    );
    expect(packProblems(long)).toEqual([
      { place: inTheme, code: 'tooMany', detail: 'cells', limit: 8 },
    ]);
  });

  it('accepts and ignores a supergame', () => {
    const pack = makePack();
    pack.supergame = { themes: [{ name: 'Озёра', question: '', answer: '' }] };
    expect(packProblems(pack)).toEqual([]);
  });
});

describe('packWarnings', () => {
  const withTypes = (rounds: number, ...at: [number, number, CellType][]) => {
    const pack = makePack(rounds);
    for (const [round, cell, type] of at)
      pack.rounds[round].themes[0].cells[cell].type = type;
    return packWarnings(pack).map(({ place, code, special }) =>
      [place.round?.index, place.cell?.label, special, code].join(' ')
    );
  };

  it('has none for one of each before the last round, or for other cells', () => {
    expect(withTypes(2, [0, 0, 'swap'], [0, 1, 'flip'])).toEqual([]);
    expect(withTypes(1, [0, 0, 'double'], [0, 1, 'double'])).toEqual([]);
    expect(packWarnings({ title: 'Empty', rounds: [] })).toEqual([]);
  });

  it('names the second one of a kind, and any in the last round', () => {
    expect(withTypes(3, [0, 0, 'swap'], [1, 1, 'swap'])).toEqual([
      '1 200 swap repeated',
    ]);
    expect(withTypes(2, [0, 0, 'flip'], [1, 0, 'flip'])).toEqual([
      '1 100 flip repeated',
      '1 100 flip inLastRound',
    ]);
  });
});

describe('meltedPrice', () => {
  it.each([
    [500, -1, 500],
    [500, 0, 500],
    [500, 4999, 500],
    [500, 5000, 400],
    [500, 12_000, 300],
    [500, 19_999, 200],
    [500, 20_000, 100],
    [500, 600_000, 100],
    [333, 5000, 266],
    [1, 20_000, 1],
  ])('of %i after %i ms is %i', (price, ms, left) =>
    expect(meltedPrice(price, ms)).toBe(left)
  );
});

describe('describeProblem', () => {
  it('names the place, and counts what has no name', () => {
    const [problem] = packProblems(packWith({ question: '' }));
    expect(describeProblem(problem)).toBe(
      'Round 1, Бобры, 300: questionMissing'
    );
    const [price] = packProblems(packWith({ price: 0 }));
    expect(describeProblem(price)).toBe('Round 1, Бобры, cell 1: badPrice');
    const [empty] = packProblems({ title: 'Empty', rounds: [] });
    expect(describeProblem(empty)).toBe('Pack: none (rounds)');
  });
});
