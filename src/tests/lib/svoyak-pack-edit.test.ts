import { describe, expect, it } from 'vitest';
import { readPack, type PackContent } from '@application/dtos/svoyak-pack.dto';
import {
  addCell,
  addRound,
  addTheme,
  changeCell,
  changeRound,
  changeTheme,
  clipUses,
  hasProblem,
  isBlank,
  newPack,
  removeCell,
  removeRound,
  removeTheme,
  uncheckedCells,
  withKeptExtras,
} from '@lib/svoyak-pack-edit';
import { makeCell, makePack } from '../domain/svoyak/fixtures';

const FIRST = { round: 0, theme: 0, cell: 0 };
const cellAt = (content: PackContent, { round, theme, cell } = FIRST) =>
  content.rounds[round].themes[theme].cells[cell];
const pricesOf = (content: PackContent, round = 0, theme = 0) =>
  content.rounds[round].themes[theme].cells.map(({ price }) => price);
/** One theme with these prices. */
const packOf = (...prices: number[]): PackContent => ({
  title: 'Pack',
  rounds: [
    {
      name: 'Round 1',
      themes: [{ name: 'Бобры', cells: prices.map((p) => makeCell(p)) }],
    },
  ],
});

describe('changeCell', () => {
  it('changes one cell and leaves the given pack alone', () => {
    const before = makePack(2);
    const ref = { round: 1, theme: 1, cell: 0 };
    const after = changeCell(before, ref, { question: 'New?' });

    expect(cellAt(after, ref).question).toBe('New?');
    expect(before).toEqual(makePack(2));
    expect(after.rounds[0]).toBe(before.rounds[0]);
    expect(after.rounds[1].themes[0]).toBe(before.rounds[1].themes[0]);
  });

  it.each([{ question: 'New?' }, { answer: 'New' }])(
    'takes the tick away with %o',
    (change) => {
      const checked = changeCell(makePack(), FIRST, { checked: true });
      expect(cellAt(checked).checked).toBe(true);
      expect(cellAt(changeCell(checked, FIRST, change)).checked).toBeFalsy();
    }
  );

  it('keeps the tick when only the price or the note changes', () => {
    const checked = changeCell(makePack(), FIRST, { checked: true });
    const after = changeCell(checked, FIRST, { price: 700, note: 'Hint' });
    expect(cellAt(after)).toMatchObject({ price: 700, checked: true });
  });

  it('keeps the tick when a clip comes or goes', () => {
    const checked = changeCell(makePack(), FIRST, { checked: true });
    const after = changeCell(checked, FIRST, { clip: { id: 'c' } });
    expect(cellAt(after)).toMatchObject({ checked: true, clip: { id: 'c' } });
  });

  it('keeps what the editor does not show', () => {
    const pack = packOf(100);
    const answerLink = { url: 'https://youtu.be/x', from: 1 };
    pack.rounds[0].themes[0].cells[0] = makeCell(100, {
      type: 'cat',
      answerLink,
    });
    const after = changeCell(pack, FIRST, { question: 'New?' });
    expect(cellAt(after)).toMatchObject({ type: 'cat', answerLink });
  });
});

describe('adding', () => {
  it.each([
    [[], [100]],
    [[300], [300, 600]],
    [
      [200, 400],
      [200, 400, 600],
    ],
    [
      [500, 100],
      [500, 100, 200],
    ],
    [
      [90_000, 100_000],
      [90_000, 100_000, 100_000],
    ],
  ])('a cell to %j goes on with the prices: %j', (prices, expected) => {
    expect(pricesOf(addCell(packOf(...prices), 0, 0))).toEqual(expected);
  });

  it('a theme repeats the prices of the one before, with empty cells', () => {
    const after = addTheme(packOf(200, 400), 0, 'Theme 2');
    expect(after.rounds[0].themes[1].name).toBe('Theme 2');
    expect(pricesOf(after, 0, 1)).toEqual([200, 400]);
    expect(cellAt(after, { round: 0, theme: 1, cell: 0 }).question).toBe('');
  });

  it('a round starts with one theme, dearer than in the round before', () => {
    const after = addRound(newPack('P', 'Round 1', 'T'), 'Round 2', 'T');
    expect(pricesOf(after, 0)).toEqual([100, 200, 300, 400, 500]);
    expect(pricesOf(after, 1)).toEqual([200, 400, 600, 800, 1000]);
  });

  it('stops at 8 cells, 8 themes and 20 rounds', () => {
    let pack = packOf(100);
    for (let n = 0; n < 25; n += 1) {
      pack = addCell(pack, 0, 0);
      pack = addTheme(pack, 0, 'T');
      pack = addRound(pack, 'R', 'T');
    }
    expect(pricesOf(pack)).toHaveLength(8);
    expect(pack.rounds[0].themes).toHaveLength(8);
    expect(pack.rounds).toHaveLength(20);
  });
});

describe('removing and renaming', () => {
  it('takes out only what was named', () => {
    const pack = makePack(2);
    expect(
      pricesOf(removeCell(packOf(100, 200, 300), { ...FIRST, cell: 1 }))
    ).toEqual([100, 300]);
    expect(removeTheme(pack, 0, 0).rounds[0].themes).toEqual(
      pack.rounds[0].themes.slice(1)
    );
    expect(removeRound(pack, 0).rounds).toEqual([pack.rounds[1]]);
  });

  it('renames a theme and a round', () => {
    const pack = makePack(2);
    const theme = changeTheme(pack, 1, 0, { name: 'Озёра' });
    expect(theme.rounds[1].themes[0].name).toBe('Озёра');
    expect(theme.rounds[1].themes[0].cells).toBe(
      pack.rounds[1].themes[0].cells
    );
    const round = changeRound(pack, 1, { name: 'Final' });
    expect(round.rounds.map(({ name }) => name)).toEqual([
      pack.rounds[0].name,
      'Final',
    ]);
  });
});

describe('newPack', () => {
  it('can be saved as it is, and only its texts are missing', () => {
    const { content, problems } = readPack(
      JSON.stringify(newPack('New pack', 'Round 1', 'Theme 1'))
    );
    expect(content).not.toBeNull();
    expect(new Set(problems.map(({ code }) => code))).toEqual(
      new Set(['questionMissing', 'answerMissing'])
    );
  });

  it('is blank until a question or an answer is written', () => {
    const pack = newPack('New pack', 'Round 1', 'Theme 1');
    expect(isBlank(pack)).toBe(true);
    expect(isBlank(changeCell(pack, FIRST, { answer: 'A' }))).toBe(false);
    for (const field of ['clip', 'answerClip']) {
      const withClip = changeCell(pack, FIRST, { [field]: { id: 'c' } });
      expect(isBlank(withClip)).toBe(false);
    }
    const answerLink = { url: 'https://youtu.be/x' };
    expect(isBlank(changeCell(pack, FIRST, { answerLink }))).toBe(false);
    expect(isBlank({ ...pack, supergame: { themes: [] } })).toBe(false);
  });
});

describe('hasProblem', () => {
  it('marks the cell itself, not its theme or a cell of the supergame', () => {
    const pack = changeCell(
      makePack(2),
      { ...FIRST, round: 1 },
      { answer: '' }
    );
    const { problems } = readPack(JSON.stringify(pack));
    expect(hasProblem(problems, { ...FIRST, round: 1 })).toBe(true);
    expect(hasProblem(problems, FIRST)).toBe(false);
    const step = { index: 0 };
    const code = 'wrongType' as const;
    const others = [
      { code, place: { round: step, theme: step } },
      { code, place: { supergame: true as const, theme: step } },
    ];
    expect(hasProblem(others, FIRST)).toBe(false);
  });
});

describe('uncheckedCells', () => {
  it('lists written questions without a tick, in the order of the game', () => {
    let pack = packOf(100, 200, 300);
    pack = changeCell(pack, FIRST, { checked: true });
    pack = changeCell(pack, { ...FIRST, cell: 1 }, { question: ' ' });
    pack = addRound(pack, 'Round 2', 'T');
    pack = changeCell(pack, { ...FIRST, round: 1 }, { question: 'Q?' });
    expect(uncheckedCells(pack)).toEqual([
      { round: 0, theme: 0, cell: 2 },
      { round: 1, theme: 0, cell: 0 },
    ]);
  });
});

describe('clipUses', () => {
  it('lists the cells of each clip in the order of the game, once each', () => {
    const second = { ...FIRST, round: 1 };
    let pack = changeCell(makePack(2), second, { answerClip: { id: 'a' } });
    pack = changeCell(pack, FIRST, {
      clip: { id: 'a', from: 1 },
      answerClip: { id: 'a' },
    });
    pack = changeCell(pack, second, { clip: { id: 'b' } });
    expect(Object.fromEntries(clipUses(pack))).toEqual({
      a: [FIRST, second],
      b: [second],
    });
    expect(clipUses(makePack()).size).toBe(0);
  });
});

describe('withKeptExtras', () => {
  const [first, second] = [100, 200].map((price) =>
    makeCell(price, { question: `Q${price}`, answer: `A${price}` })
  );
  const packWith = (
    ...cells: PackContent['rounds'][0]['themes'][0]['cells']
  ) => ({
    title: 'Pack',
    rounds: [{ name: 'Round 1', themes: [{ name: 'Бобры', cells }] }],
  });
  const checksOf = (content: PackContent) =>
    content.rounds[0].themes[0].cells.map(({ checked }) => checked ?? false);

  it('finds the same question and answer wherever they moved', () => {
    const before = packWith({ ...first, checked: true }, second);
    const pasted = packWith(second, { ...first, price: 900 });
    expect(checksOf(withKeptExtras([before], pasted))).toEqual([false, true]);
  });

  it('drops the tick when the question or the answer changed', () => {
    const before = packWith(
      { ...first, checked: true },
      { ...second, checked: true }
    );
    const pasted = packWith(
      { ...first, question: 'Other' },
      { ...second, answer: 'Other' }
    );
    expect(checksOf(withKeptExtras([before], pasted))).toEqual([false, false]);
  });

  it('ignores ticks that come with the pasted text', () => {
    const pasted = packWith({ ...first, checked: true });
    expect(checksOf(withKeptExtras([packWith(first)], pasted))).toEqual([
      false,
    ]);
  });

  it('ignores spaces at the ends, which are not stored', () => {
    const before = packWith({ ...first, question: ' Q100 ', checked: true });
    expect(checksOf(withKeptExtras([before], packWith(first)))).toEqual([true]);
  });

  it('finds a tick in the stored pack after a paste without the question', () => {
    const stored = packWith({ ...first, checked: true });
    const inEditor = packWith(second);
    expect(
      checksOf(withKeptExtras([inEditor, stored], packWith(first, second)))
    ).toEqual([true, false]);
  });

  it('a tick taken away in the editor does not come back', () => {
    const stored = packWith({ ...first, checked: true });
    const inEditor = packWith({ ...first, checked: false });
    expect(
      checksOf(withKeptExtras([inEditor, stored], packWith(first)))
    ).toEqual([false]);
  });

  it('keeps the clips of the same question, never those in the pasted text', () => {
    const clip = { id: 'mine', from: 1.5 };
    const answerClip = { id: 'answer' };
    const before = packWith({ ...first, clip, answerClip }, second);
    const pasted = packWith(
      { ...first, clip: { id: 'theirs' } },
      { ...second, clip: { id: 'theirs' } },
      makeCell(300, { answerClip: { id: 'theirs' } })
    );
    const [kept, plain, added] = withKeptExtras([before], pasted).rounds[0]
      .themes[0].cells;
    expect(kept).toMatchObject({ clip, answerClip });
    for (const cell of [plain, added]) {
      expect(cell.clip).toBeUndefined();
      expect(cell.answerClip).toBeUndefined();
    }
  });

  it('gives clips of repeated text in order, and none to empty cells', () => {
    const empty = makeCell(300, { question: '', answer: ' ' });
    const [x, y, z] = ['x', 'y', 'z'].map((id) => ({ id }));
    const before = packWith(
      { ...first, clip: x },
      { ...first, clip: y },
      { ...empty, clip: z }
    );
    const pasted = packWith(first, first, first, empty, empty);
    const { cells } = withKeptExtras([before], pasted).rounds[0].themes[0];
    expect(cells.map(({ clip }) => clip)).toEqual([
      x,
      y,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('a clip taken off in the editor does not come back', () => {
    const stored = packWith({ ...first, clip: { id: 'c' } });
    const after = withKeptExtras([packWith(first), stored], packWith(first));
    expect(after.rounds[0].themes[0].cells[0].clip).toBeUndefined();
  });
});
