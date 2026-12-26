import type { PublicView } from '@application/dtos/svoyak.dto';

export const makeView = (over: Partial<PublicView> = {}): PublicView => ({
  gameId: 'g1',
  version: 1,
  joinCode: 'ABCD',
  tvLanguage: 'en',
  phase: 'board',
  roundName: 'Round 1',
  roundNumber: 1,
  roundCount: 1,
  noMinus: false,
  surprises: 0,
  board: [
    {
      theme: 'Бобры',
      cells: [
        { price: 100, used: true },
        { price: 200, used: false },
      ],
    },
    { theme: 'Космос', cells: [{ price: 100, used: false }] },
  ],
  seats: [
    { id: 'misha', name: 'Миша', score: 0, tested: false, color: 0 },
    { id: 'lena', name: 'Лена', score: 100, tested: true, color: 1 },
  ],
  chooser: 'misha',
  question: null,
  ...over,
});

export const makeQuestion = (
  over: Partial<NonNullable<PublicView['question']>> = {}
): NonNullable<PublicView['question']> => ({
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
  ...over,
});

/** A view while a question is played. */
export const makeQuestionView = (
  question: Parameters<typeof makeQuestion>[0] = {},
  over: Partial<PublicView> = {}
): PublicView =>
  makeView({ phase: 'question', question: makeQuestion(question), ...over });
