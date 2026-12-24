import type { PackCell, PackContent } from '@domain/svoyak/pack';

export const makeCell = (price: number, over: Partial<PackCell> = {}) => ({
  price,
  type: 'normal' as const,
  question: `Question for ${price}`,
  answer: `Answer for ${price}`,
  ...over,
});

/** Two themes of two cells (100 and 200) in every round. */
export const makePack = (rounds = 1): PackContent => ({
  title: 'Test pack',
  rounds: Array.from({ length: rounds }, (_, index) => ({
    name: `Round ${index + 1}`,
    themes: ['Бобры', 'Еда'].map((name) => ({
      name,
      cells: [makeCell(100), makeCell(200)],
    })),
  })),
});
