import { describe, expect, it } from 'vitest';
import type { PublicView } from '@application/dtos/svoyak.dto';
import {
  firstShow,
  isAnswerShown,
  nextShow,
  type Show,
} from '@lib/svoyak-show';
import { makeQuestionView, makeView } from './svoyak-fixtures';

const winner = { seatId: 'lena', reactionMs: 300 };
const scored = (score: number) =>
  makeView().seats.map((seat) =>
    seat.id === 'lena' ? { ...seat, score } : seat
  );
const open = makeQuestionView({ openingId: 'o1' }, { version: 2 });
const pressed = makeQuestionView({ openingId: 'o1', winner }, { version: 3 });
const right = makeQuestionView(
  { revealed: true },
  { version: 4, chooser: 'lena', seats: scored(300) }
);
const wrong = makeQuestionView(
  { revealed: true },
  { version: 4, seats: scored(-100) }
);

const play = (...views: PublicView[]): Show => {
  const [first = open, ...rest] = views;
  return rest.reduce(nextShow, firstShow(first));
};

describe('nextShow', () => {
  it('plays nothing on the first state, but keeps a winner in it', () => {
    expect(play(pressed)).toMatchObject({
      moment: null,
      before: null,
      held: { seatId: 'lena', gain: null },
    });
    expect(play(right).held).toBeNull();
  });

  it('names the press and the state before it', () => {
    const show = play(open, pressed);
    expect(show.moment).toEqual({ kind: 'press', seatId: 'lena' });
    expect(show.before).toBe(open);
    expect(show.held).toEqual({ seatId: 'lena', gain: null });
  });

  it('keeps the same moment when the same state is read again', () => {
    const show = play(open, pressed);
    const again = nextShow(show, { ...pressed });
    expect(again.moment).toBe(show.moment);
    expect(again.before).toBe(open);
  });

  it('ignores an older state, and does not play the newer one twice', () => {
    const show = play(open, pressed);
    const old = nextShow(show, open);
    expect(old).toEqual({ ...show, given: open });
    expect(nextShow(old, { ...pressed }).moment).toBe(show.moment);
  });

  it('keeps the colour of a right answer while the answer shows', () => {
    const show = play(open, pressed, right);
    expect(show.held).toEqual({ seatId: 'lena', gain: 200 });
    const corrected = nextShow(show, { ...right, version: 5 });
    expect(corrected.moment).toBeNull();
    expect(corrected.held).toEqual(show.held);
  });

  it('drops the colour after a wrong answer', () => {
    const show = play(open, pressed, wrong);
    expect(show.moment?.kind).toBe('wrong');
    expect(show.held).toBeNull();
  });

  it('drops the colour on the board and on another shown answer', () => {
    const show = play(open, pressed, right);
    expect(nextShow(show, makeView({ version: 5 })).held).toBeNull();
    const other = makeQuestionView(
      { revealed: true, theme: 'Космос', price: 100 },
      { version: 5 }
    );
    expect(nextShow(show, other).held).toBeNull();
  });

  it('plays a second join, which has the same version', () => {
    const [misha, lena] = makeView().seats;
    const lobby = makeView({ phase: 'lobby', seats: [] });
    const one = { ...lobby, seats: misha ? [misha] : [] };
    const two = { ...lobby, seats: misha && lena ? [misha, lena] : [] };
    expect(play(lobby, one, two).moment).toEqual({
      kind: 'join',
      seatIds: ['lena'],
    });
  });
});

describe('isAnswerShown', () => {
  const view = { public: right, questionText: 'Что?', answer: null };
  it('waits for the text of the answer', () => {
    expect(isAnswerShown(view)).toBe(false);
    expect(isAnswerShown({ ...view, answer: 'Плотины' })).toBe(true);
    expect(isAnswerShown({ ...view, public: open, answer: 'x' })).toBe(false);
  });

  it('does not wait in the warm-up, whose texts are built in', () => {
    const warmUp = makeQuestionView({ revealed: true, warmUp: true });
    expect(isAnswerShown({ ...view, public: warmUp })).toBe(true);
  });
});
