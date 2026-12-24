import { describe, expect, it } from 'vitest';
import { packProblems, type PackCell } from '@domain/svoyak/pack';
import { makeCell, makePack } from './fixtures';

const packWith = (cell: Partial<PackCell>) => {
  const pack = makePack();
  pack.rounds[0].themes[0].cells = [makeCell(300, cell)];
  return pack;
};

describe('packProblems', () => {
  it('finds nothing in a complete pack', () => {
    expect(packProblems(makePack(2))).toEqual([]);
  });

  it.each([
    [{ question: '' }, 'question is missing'],
    [{ question: '  ' }, 'question is missing'],
    [{ answer: '' }, 'answer is missing'],
    [{ type: 'cat' as const }, 'special cells are not supported yet'],
  ])('names the cell for %o', (cell, message) => {
    expect(packProblems(packWith(cell))).toEqual([
      { path: 'Round 1, Бобры, 300', message },
    ]);
  });

  it.each([0, -100, 10.5])('refuses the price %d', (price) => {
    expect(packProblems(packWith({ price }))).toEqual([
      {
        path: `Round 1, Бобры, ${price}`,
        message: 'price must be a whole number above 0',
      },
    ]);
  });

  it('needs at least one round, theme and cell', () => {
    expect(packProblems({ title: 'Empty', rounds: [] })).toEqual([
      { path: 'Pack', message: 'there are no rounds' },
    ]);
    const noThemes = makePack();
    noThemes.rounds[0].themes = [];
    expect(packProblems(noThemes)).toEqual([
      { path: 'Round 1', message: 'there are no themes' },
    ]);
    const noCells = makePack();
    noCells.rounds[0].themes[1].cells = [];
    expect(packProblems(noCells)).toEqual([
      { path: 'Round 1, Еда', message: 'there are no cells' },
    ]);
  });

  it('refuses more than 20 rounds, 8 themes or 8 cells', () => {
    expect(packProblems(makePack(20))).toEqual([]);
    expect(packProblems(makePack(21))).toEqual([
      { path: 'Pack', message: 'at most 20 rounds are allowed' },
    ]);

    const wide = makePack();
    wide.rounds[0].themes = Array.from({ length: 9 }, () => ({
      name: 'Еда',
      cells: [makeCell(100)],
    }));
    expect(packProblems(wide)).toEqual([
      { path: 'Round 1', message: 'at most 8 themes are allowed' },
    ]);

    const long = makePack();
    long.rounds[0].themes[0].cells = Array.from({ length: 9 }, () =>
      makeCell(100)
    );
    expect(packProblems(long)).toEqual([
      { path: 'Round 1, Бобры', message: 'at most 8 cells are allowed' },
    ]);
  });

  it('accepts and ignores a supergame', () => {
    const pack = makePack();
    pack.supergame = { themes: [{ name: 'Озёра', question: '', answer: '' }] };
    expect(packProblems(pack)).toEqual([]);
  });
});
