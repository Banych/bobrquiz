import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it } from 'vitest';
import type { RemoteView, TvView } from '@application/dtos/svoyak.dto';
import {
  applyHostState,
  remoteWithPublic,
  svoyakHostKey,
  tvWithPublic,
} from '@hooks/use-svoyak-host';
import { makeQuestionView, makeView } from '../lib/svoyak-fixtures';

const open = { openingId: 'o1', mayPress: ['misha', 'lena'] };
const winner = { seatId: 'lena', reactionMs: 300 };

const clip = {
  startId: 'c1',
  playing: true,
  file: { kind: 'sound' as const, url: 'https://files/a.mp3' },
};

const tv = (view = makeQuestionView(open)): TvView => ({
  public: view,
  questionText: 'Что строят бобры?',
  answer: null,
  clip,
  answerLink: null,
  wroteCount: 0,
  written: [],
  loadAhead: ['https://files/a.mp3'],
});
const remote = (view = makeQuestionView(open)): RemoteView => ({
  public: view,
  questionText: 'Что строят бобры?',
  answer: 'Плотины',
  note: 'Хатка тоже',
  presses: [{ seatId: 'lena', reactionMs: 300, late: false }],
  canUndo: true,
  moving: ['misha'],
  slowLastWinner: true,
  clip,
  hasAnswerLink: true,
  giftPoints: null,
  receivers: [],
  targets: [],
  wroteCount: 0,
  answers: [],
});

describe('tvWithPublic', () => {
  it('names the winner and keeps the question', () => {
    const next = makeQuestionView({ openingId: 'o1', winner }, { version: 2 });
    expect(tvWithPublic(tv(), next)).toEqual({ ...tv(), public: next });
  });

  it('hides the answer again after an undo', () => {
    const revealed = makeQuestionView({ revealed: true });
    const shown = { ...tv(revealed), answer: 'Плотины' };
    expect(tvWithPublic(shown, makeQuestionView(open)).answer).toBeNull();
    expect(tvWithPublic(shown, revealed).answer).toBe('Плотины');
  });

  it('hides the link of the answer with it', () => {
    const revealed = makeQuestionView({ revealed: true });
    const answerLink = { url: 'https://youtu.be/x' };
    const shown = { ...tv(revealed), answerLink };
    expect(tvWithPublic(shown, revealed).answerLink).toEqual(answerLink);
    expect(tvWithPublic(shown, makeQuestionView(open)).answerLink).toBeNull();
    expect(tvWithPublic(shown, makeView()).answerLink).toBeNull();
  });

  it('keeps the clip until the answer arrives, so that nothing jumps', () => {
    const revealed = makeQuestionView({ revealed: true });
    const waiting = tvWithPublic(tv(), revealed);
    expect(waiting).toMatchObject({ answer: null, clip });
    expect(tvWithPublic(waiting, revealed).clip).toEqual(clip);
  });

  it('drops the clip when the answer is hidden again', () => {
    const revealed = makeQuestionView({ revealed: true });
    expect(tvWithPublic(tv(revealed), makeQuestionView(open)).clip).toBeNull();
    expect(remoteWithPublic(remote(), revealed).clip).toBeNull();
  });

  it('drops the clip when an undo brings the surprise back', () => {
    const surprise = makeQuestionView({ special: 'double', intro: true });
    expect(tvWithPublic(tv(), surprise).clip).toBeNull();
    expect(remoteWithPublic(remote(), surprise).clip).toBeNull();
  });

  it.each([
    ['the board', makeView()],
    ['another price', makeQuestionView({ price: 300 })],
    ['another theme', makeQuestionView({ theme: 'Космос' })],
    ['a doubled price', makeQuestionView({ special: 'double' })],
  ])('drops the question at %s', (_name, next) =>
    expect(tvWithPublic(tv(), next)).toEqual({
      public: next,
      questionText: null,
      answer: null,
      clip: null,
      answerLink: null,
      wroteCount: 0,
      written: [],
      loadAhead: ['https://files/a.mp3'],
    })
  );
});

describe('a question whose price changes', () => {
  it('stays on the screen, from the bag and with a falling price', () => {
    for (const special of ['cat', 'melt'] as const) {
      const before = makeQuestionView({ special, price: 500 });
      const next = makeQuestionView({ special, price: 300 }, { version: 2 });
      expect(tvWithPublic(tv(before), next).questionText).not.toBeNull();
      expect(remoteWithPublic(remote(before), next).answer).toBe('Плотины');
    }
  });

  it('gives way to another cell of its kind', () => {
    const before = makeQuestionView({ special: 'melt', price: 500 });
    const board = before.board.map((row) => ({
      ...row,
      cells: row.cells.map((cell) => ({ ...cell, used: true })),
    }));
    const next = makeQuestionView({ special: 'melt', price: 200 }, { board });
    expect(tvWithPublic(tv(before), next).questionText).toBeNull();
  });
});

describe('remoteWithPublic', () => {
  it('lists who may get the question only while it is given', () => {
    const bag = makeQuestionView({ special: 'cat', intro: true });
    const shown = { ...remote(bag), receivers: ['lena'] };
    expect(remoteWithPublic(shown, bag).receivers).toEqual(['lena']);
    const given = makeQuestionView({ special: 'cat', answerer: 'lena' });
    expect(remoteWithPublic(shown, given).receivers).toEqual([]);
    expect(remoteWithPublic(shown, makeView()).receivers).toEqual([]);
  });

  it('lists whose score may change only while its winner answers', () => {
    const swap = { special: 'swap' as const, openingId: 'o1' };
    const judged = makeQuestionView({ ...swap, winner });
    const shown = { ...remote(judged), targets: ['misha'] };
    expect(remoteWithPublic(shown, judged).targets).toEqual(['misha']);
    const other = { seatId: 'misha', reactionMs: 300 };
    for (const next of [
      makeQuestionView(swap),
      makeQuestionView({ ...swap, winner: other }),
      makeQuestionView({ ...swap, openingId: null, revealed: true }),
      makeView(),
    ])
      expect(remoteWithPublic(shown, next).targets).toEqual([]);
  });

  it('keeps the presses of the same opening only', () => {
    const judged = makeQuestionView({ openingId: 'o1', winner });
    expect(remoteWithPublic(remote(), judged)).toEqual({
      ...remote(),
      public: judged,
    });
    const reopened = makeQuestionView({ openingId: 'o2' });
    expect(remoteWithPublic(remote(), reopened)).toEqual({
      ...remote(),
      public: reopened,
      presses: [],
    });
  });

  it('keeps the points of a gift with its question only', () => {
    const gift = makeQuestionView({ special: 'bonus' });
    const shown = { ...remote(gift), giftPoints: 500 };
    expect(remoteWithPublic(shown, gift).giftPoints).toBe(500);
    expect(remoteWithPublic(shown, makeView()).giftPoints).toBeNull();
  });

  it('drops the question at the board', () => {
    const next = makeView();
    expect(remoteWithPublic(remote(), next)).toEqual({
      public: next,
      questionText: null,
      answer: null,
      note: null,
      presses: [],
      canUndo: true,
      moving: ['misha'],
      slowLastWinner: true,
      clip: null,
      hasAnswerLink: false,
      giftPoints: null,
      receivers: [],
      targets: [],
      wroteCount: 0,
      answers: [],
    });
  });
});

describe('an answer from everybody', () => {
  const ask = (open: boolean, askId = 'w1', revealed = false) =>
    makeQuestionView({ special: 'all', writing: { askId, open }, revealed });
  const answers = [{ seatId: 'lena', answer: 'Плотины', matches: true }];
  const written = [{ seatId: 'lena', answer: 'Плотины', correct: true }];

  it('keeps the count while the same writing goes on, or closes', () => {
    const shownTv = { ...tv(ask(true)), wroteCount: 2 };
    const shownRemote = { ...remote(ask(true)), wroteCount: 2 };
    expect(tvWithPublic(shownTv, ask(false)).wroteCount).toBe(2);
    expect(remoteWithPublic(shownRemote, ask(false)).wroteCount).toBe(2);
    for (const next of [ask(true, 'w2'), ask(false, 'w1', true), makeView()]) {
      expect(tvWithPublic(shownTv, next).wroteCount).toBe(0);
      expect(remoteWithPublic(shownRemote, next).wroteCount).toBe(0);
    }
  });

  it('keeps the answers on the remote only until they are confirmed', () => {
    const shown = { ...remote(ask(false)), answers };
    expect(remoteWithPublic(shown, ask(false)).answers).toEqual(answers);
    for (const next of [ask(true), ask(false, 'w1', true), makeView()])
      expect(remoteWithPublic(shown, next).answers).toEqual([]);
  });

  it('takes them off the TV when an undo hides them again', () => {
    const shown = { ...tv(ask(false, 'w1', true)), written };
    expect(tvWithPublic(shown, ask(false, 'w1', true)).written).toEqual(
      written
    );
    expect(tvWithPublic(shown, ask(false)).written).toEqual([]);
  });
});

describe('applyHostState', () => {
  const key = svoyakHostKey('g1', 'tv');
  let client: QueryClient;
  beforeEach(() => {
    client = new QueryClient();
  });

  it('shows the public part at once, and an older poll changes nothing', async () => {
    client.setQueryData(key, tv());
    let arrive: (view: TvView) => void = () => undefined;
    const response = new Promise<TvView>((resolve) => {
      arrive = resolve;
    });
    const poll = client
      .fetchQuery({ queryKey: key, queryFn: () => response })
      .catch(() => undefined);
    const next = makeQuestionView({ openingId: 'o1', winner }, { version: 2 });

    await expect(applyHostState(client, key, next, tvWithPublic)).resolves.toBe(
      true
    );
    arrive(tv());
    await poll;

    expect(client.getQueryData<TvView>(key)?.public).toEqual(next);
  });

  it('ignores a state that is not newer', async () => {
    client.setQueryData(key, tv());
    await expect(
      applyHostState(client, key, makeView(), tvWithPublic)
    ).resolves.toBe(false);
    expect(client.getQueryData(key)).toEqual(tv());
  });

  it('waits for its own view when it has none yet', async () => {
    await expect(
      applyHostState(client, key, makeView(), tvWithPublic)
    ).resolves.toBe(true);
    expect(client.getQueryData(key)).toBeUndefined();
  });
});
