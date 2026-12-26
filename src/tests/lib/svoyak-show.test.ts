import { describe, expect, it } from 'vitest';
import type { PublicView } from '@application/dtos/svoyak.dto';
import {
  firstShow,
  isAnswerShown,
  isReadyToPlay,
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

  it('starts again from a lower version, as after a forged state', () => {
    const forged = makeView({ version: 1e9 });
    const back = play(open, forged, open);
    expect(back).toEqual(firstShow(open));
    const show = nextShow(back, pressed);
    expect(show.moment).toEqual({ kind: 'press', seatId: 'lena' });
    expect(show.held).toEqual({ seatId: 'lena', gain: null });
  });

  it('forgets the winner of a forged state', () => {
    const forged = { ...pressed, version: 1e9 };
    expect(play(open, forged, open).held).toBeNull();
    expect(play(forged, { ...open, version: 1e9 }).held).toBeNull();
  });

  it('keeps the colour of a right answer while the answer shows', () => {
    const show = play(open, pressed, right);
    expect(show.held).toEqual({ seatId: 'lena', gain: 200 });
    const corrected = nextShow(show, { ...right, version: 5 });
    expect(corrected.moment).toBeNull();
    expect(corrected.held).toEqual(show.held);
  });

  it('keeps the colour, but no gain, when scores were swapped', () => {
    const swapped = makeQuestionView(
      {
        revealed: true,
        changed: [
          { seatId: 'lena', from: 100, to: 0 },
          { seatId: 'misha', from: 0, to: 100 },
        ],
        changedBy: 'lena',
      },
      { version: 4, chooser: 'lena', seats: scored(0) }
    );
    expect(play(open, pressed, swapped).held).toEqual({
      seatId: 'lena',
      gain: null,
    });
    // The price was taken, undone and swapped while the TV was away
    const late = nextShow(play(open, pressed, right), {
      ...swapped,
      version: 7,
    });
    expect(late.held).toBeNull();
    // Or somebody else was right after all
    const { question } = swapped;
    const other = question && { ...question, changedBy: 'misha' };
    const shown = play(open, pressed, swapped);
    expect(
      nextShow(shown, { ...swapped, version: 9, question: other }).held
    ).toBeNull();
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
  const view = {
    public: right,
    questionText: 'Что?',
    answer: null,
    clip: null,
    answerLink: null,
    wroteCount: 0,
    written: [],
    loadAhead: [],
  };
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

describe('isReadyToPlay', () => {
  it('makes only what moves the answer wait for its text', () => {
    const score = { seatId: 'lena', from: 100, to: 300 };
    expect(isReadyToPlay({ kind: 'right', ...score }, false)).toBe(false);
    expect(isReadyToPlay({ kind: 'reveal' }, false)).toBe(false);
    expect(isReadyToPlay({ kind: 'right', ...score }, true)).toBe(true);
    // The same before and after, so the text does not start it again
    expect(isReadyToPlay({ kind: 'wrong', ...score }, false)).toBe(true);
    expect(isReadyToPlay({ kind: 'wrong', ...score }, true)).toBe(true);
  });
});
