import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  circleAt,
  countScore,
  insetTo,
  playMotion,
  RULES_MS,
} from '@lib/svoyak-motion';

const screen = { left: 10, top: 20, right: 1010, bottom: 620 };
const key = { left: 110, top: 70, right: 210, bottom: 120 };

/** As much of an element as the motion touches. */
type FakeElement = {
  dataset: Record<string, string>;
  children: FakeElement[];
  textContent: string;
  cancel: ReturnType<typeof vi.fn>;
  animate: ReturnType<
    typeof vi.fn<
      (frames: Keyframe[], options: object) => { cancel: () => void }
    >
  >;
  getBoundingClientRect: () => typeof screen;
  querySelector: (selector: string) => FakeElement | null;
  querySelectorAll: (selector: string) => FakeElement[];
};

const makeElement = (
  data: Record<string, string> = {},
  children: FakeElement[] = [],
  textContent = ''
): FakeElement => {
  const cancel = vi.fn();
  const find = (selector: string) => {
    const [, name = '', value] = /data-(\w+)(?:="(.*)")?/.exec(selector) ?? [];
    const all = (list: FakeElement[]): FakeElement[] =>
      list.flatMap((child) => [child, ...all(child.children)]);
    return all(children).filter(({ dataset }) =>
      value === undefined ? name in dataset : dataset[name] === value
    );
  };
  return {
    dataset: data,
    children,
    textContent,
    cancel,
    animate: vi.fn(() => ({ cancel })),
    getBoundingClientRect: () => ('seat' in data ? key : screen),
    querySelector: (selector) => find(selector)[0] ?? null,
    querySelectorAll: find,
  };
};
const asElement = (element: FakeElement) => element as unknown as HTMLElement;

const reduceMotion = (matches: boolean) =>
  vi.stubGlobal('window', { matchMedia: () => ({ matches }) });

let frames: FrameRequestCallback[] = [];
beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (step: FrameRequestCallback) =>
    frames.push(step)
  );
  vi.spyOn(performance, 'now').mockReturnValue(0);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const runFrame = (now: number) => frames.shift()?.(now);

const makeSeat = (score: string) => {
  const number = makeElement({ m: 'score' }, [], score);
  return { number, seat: makeElement({ seat: 'lena' }, [number]) };
};

describe('the shapes of the motion', () => {
  it('starts a question at its key', () => {
    expect(insetTo(screen, key)).toBe(
      'inset(50px 800px 500px 100px round 14px)'
    );
  });

  it('starts the flood at the top middle of the player', () => {
    expect(circleAt(screen, key, 0)).toBe('circle(0% at 150px 50px)');
  });
});

describe('countScore', () => {
  it('counts from the old score and ends on the shown one', () => {
    const { number, seat } = makeSeat('300');
    countScore(asElement(seat), 100, 300);
    expect(number.textContent).toBe('100');
    runFrame(300);
    expect(Number(number.textContent)).toBeGreaterThan(100);
    expect(Number(number.textContent)).toBeLessThan(300);
    runFrame(600);
    expect(number.textContent).toBe('300');
    expect(frames).toEqual([]);
  });

  it('leaves a score alone that was changed meanwhile', () => {
    const { number, seat } = makeSeat('300');
    countScore(asElement(seat), 100, 300);
    number.textContent = '500';
    runFrame(300);
    expect(number.textContent).toBe('500');
    expect(frames).toEqual([]);
  });

  it('does not start on another score than the one it leads to', () => {
    const { number, seat } = makeSeat('500');
    countScore(asElement(seat), 100, 300);
    expect(number.textContent).toBe('500');
  });
});

describe('playMotion', () => {
  const wrong = { kind: 'wrong', seatId: 'lena', from: 100, to: -100 } as const;

  it('touches nothing with reduced motion', () => {
    reduceMotion(true);
    const root = new Proxy({} as HTMLElement, {
      get: () => {
        throw new Error('touched');
      },
    });
    expect(() =>
      playMotion(root, { kind: 'press', seatId: 'lena' })()
    ).not.toThrow();
    expect(() => playMotion(root, wrong)()).not.toThrow();
  });

  it('floods from the player and ends at once when asked', () => {
    reduceMotion(false);
    const press = makeElement({ m: 'press' });
    const question = makeElement({ m: 'question' }, [makeSeat('100').seat]);
    const end = playMotion(asElement(makeElement({}, [question, press])), {
      kind: 'press',
      seatId: 'lena',
    });
    expect(press.animate.mock.calls[0]?.[0]).toEqual([
      { clipPath: 'circle(0% at 150px 50px)' },
      { clipPath: 'circle(150% at 150px 50px)' },
    ]);
    end();
    expect(press.cancel).toHaveBeenCalledOnce();
  });

  it.each(['question', 'answer-slide'])(
    'drains a wrong answer to the player on the %s',
    (under) => {
      reduceMotion(false);
      const drain = makeElement({ m: 'drain' });
      const slide = makeElement({ m: under }, [makeSeat('−100').seat]);
      playMotion(asElement(makeElement({}, [slide, drain])), wrong);
      expect(drain.animate.mock.calls[0]?.[0]).toEqual([
        { clipPath: 'circle(150% at 150px 50px)' },
        { clipPath: 'circle(0% at 150px 50px)' },
      ]);
    }
  );

  it.each([0, RULES_MS])('brings the board %i ms after the start', (wait) => {
    reduceMotion(false);
    const boardKey = makeElement({ m: 'key', cell: '0.0' });
    const rules = makeElement({ m: 'rules' });
    const root = makeElement({}, wait ? [boardKey, rules] : [boardKey]);
    playMotion(asElement(root), { kind: 'board' });
    expect(boardKey.animate.mock.calls[0]?.[1]).toMatchObject({ delay: wait });
    expect(rules.animate).toHaveBeenCalledTimes(wait ? 1 : 0);
  });

  it('grows a surprise out of its key, then moves its parts', () => {
    reduceMotion(false);
    const names = ['special', 'special-icon', 'special-name', 'special-rule'];
    const [slide, ...inside] = names.map((m) => makeElement({ m }));
    const board = makeElement({ cell: '0.1' });
    const root = makeElement({}, [board, slide, ...inside]);
    playMotion(asElement(root), {
      kind: 'special',
      cell: { theme: 0, cell: 1 },
    });
    for (const part of [board, slide, ...inside])
      expect(part.animate).toHaveBeenCalledOnce();
  });

  it('counts the score of the robbed player down too', () => {
    reduceMotion(false);
    const lena = makeSeat('100');
    const mishaScore = makeElement({ m: 'score' }, [], '−100');
    const misha = makeElement({ seat: 'misha' }, [mishaScore]);
    playMotion(asElement(makeElement({}, [lena.seat, misha])), {
      kind: 'right',
      seatId: 'lena',
      from: 0,
      to: 100,
      robbed: { seatId: 'misha', from: 0, to: -100 },
    });
    expect([lena.number.textContent, mishaScore.textContent]).toEqual([
      '0',
      '0',
    ]);
  });

  it('counts the changed scores only', () => {
    reduceMotion(false);
    const lena = makeSeat('0');
    const mishaScore = makeElement({ m: 'score' }, [], '−300');
    const misha = makeElement({ seat: 'misha' }, [mishaScore]);
    playMotion(asElement(makeElement({}, [lena.seat, misha])), {
      kind: 'right',
      seatId: 'lena',
      from: 0,
      to: 0,
      changed: [{ seatId: 'misha', from: 300, to: -300 }],
    });
    expect([lena.number.textContent, mishaScore.textContent]).toEqual([
      '0',
      '300',
    ]);
  });

  it('survives a screen without the parts it moves', () => {
    reduceMotion(false);
    const root = asElement(makeElement());
    expect(() => playMotion(root, wrong)()).not.toThrow();
    expect(() => playMotion(root, { kind: 'finished' })()).not.toThrow();
    expect(() =>
      playMotion(root, { kind: 'open', cell: { theme: 0, cell: 1 } })()
    ).not.toThrow();
  });
});
