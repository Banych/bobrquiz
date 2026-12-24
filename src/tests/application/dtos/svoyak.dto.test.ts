import { describe, expect, it } from 'vitest';
import {
  PublicViewSchema,
  RemoteViewSchema,
  TvViewSchema,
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
  board: [{ theme: 'Бобры', cells: [{ price: 100, used: true }] }],
  seats: [{ id: 'lena', name: 'Лена', score: -100, tested: true }],
  chooser: null,
  question: {
    theme: 'Бобры',
    price: 100,
    openingId: 'o1',
    mayPress: [],
    winner: { seatId: 'lena', reactionMs: 310 },
    revealed: false,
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
    const texts = { questionText: null, answer: null };
    const remote = { ...texts, note: null, presses: [], canUndo: false };
    expect(TvViewSchema.safeParse(texts).success).toBe(false);
    expect(RemoteViewSchema.safeParse(remote).success).toBe(false);
    expect(
      TvViewSchema.safeParse({ ...texts, public: publicView }).success
    ).toBe(true);
    expect(
      RemoteViewSchema.safeParse({ ...remote, public: publicView }).success
    ).toBe(true);
  });
});
