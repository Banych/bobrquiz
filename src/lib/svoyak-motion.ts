import { SEAT_COLORS } from './svoyak-color';
import type { Moment } from './svoyak-moment';
import { scoreText } from './svoyak-board';

/**
 * The TV's motion. The screens are complete without it: each animation only
 * leads to what is already there, so a missed one costs nothing. The parts are
 * found by `data-m`, a player's by `data-seat`, a key by `data-cell`.
 */

const POP = 'cubic-bezier(.2,1.5,.4,1)';
const OUT = 'cubic-bezier(.2,.8,.2,1)';
/** How long the winners rise, before the confetti and the sound. */
export const PODIUM_MS = 1700;

export const isMotionReduced = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;

/** The clip that leaves only `inner` of `outer` visible. */
export const insetTo = (outer: Box, inner: Box): string =>
  `inset(${inner.top - outer.top}px ${outer.right - inner.right}px ${
    outer.bottom - inner.bottom
  }px ${inner.left - outer.left}px round 14px)`;

/** A circle around the top middle of `inner`. */
export const circleAt = (outer: Box, inner: Box, percent: number): string =>
  `circle(${percent}% at ${(inner.left + inner.right) / 2 - outer.left}px ${
    inner.top - outer.top
  }px)`;

/** How long the rule of a round is read before its board comes. */
export const RULES_MS = 3500;

/** From any point of the screen, this reaches the opposite corner. */
const WHOLE_SCREEN = 150;

const part = (root: ParentNode, name: string): HTMLElement | null =>
  root.querySelector(`[data-m="${name}"]`);
const parts = (root: ParentNode, name: string): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>(`[data-m="${name}"]`),
];
const seatIn = (root: ParentNode | null, id: string): HTMLElement | null =>
  [...(root?.querySelectorAll<HTMLElement>('[data-seat]') ?? [])].find(
    ({ dataset }) => dataset.seat === id
  ) ?? null;

/** Counts to the score that is already shown, unless a newer one replaces it. */
export const countScore = (
  seat: HTMLElement | null,
  from: number,
  to: number
) => {
  const score = seat && part(seat, 'score');
  if (!score || score.textContent !== scoreText(to)) return;
  const start = performance.now();
  let written = score.textContent;
  const step = (now: number) => {
    if (score.textContent !== written) return;
    const left = 1 - Math.min(1, Math.max(0, (now - start) / 600));
    written = scoreText(Math.round(to + (from - to) * left ** 3));
    score.textContent = written;
    if (left > 0) requestAnimationFrame(step);
  };
  step(start);
};

/** Plays a moment on the TV; the returned function ends it at once. */
export const playMotion = (root: HTMLElement, moment: Moment): (() => void) => {
  if (isMotionReduced()) return () => undefined;
  const running: Animation[] = [];
  const bits: HTMLElement[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  const move = (
    element: HTMLElement | null,
    frames: Keyframe[],
    options: KeyframeAnimationOptions
  ) => {
    if (!element) return;
    running.push(element.animate(frames, { fill: 'backwards', ...options }));
  };
  /** From `frame` to how the element looks anyway. */
  const enter = (
    element: HTMLElement | null,
    frame: Keyframe,
    options: KeyframeAnimationOptions
  ) => move(element, [{ ...frame, offset: 0 }], options);

  const confetti = (count: number) => {
    const sky = part(root, 'confetti');
    if (!sky) return;
    for (let index = 0; index < count; index += 1) {
      const bit = document.createElement('div');
      bit.style.cssText = `position:absolute;top:-4%;left:${
        10 + Math.random() * 80
      }%;width:2.6vmin;height:2.2vmin;border-radius:.6vmin;background:${
        SEAT_COLORS[index % SEAT_COLORS.length]
      }`;
      sky.append(bit);
      bits.push(bit);
      const fall = bit.animate(
        [
          { transform: 'none' },
          {
            transform: `translate(${Math.random() * 30 - 15}vmin, 112vmin) rotate(${
              Math.random() * 900 - 450
            }deg)`,
          },
        ],
        {
          duration: 1500 + Math.random() * 1400,
          delay: Math.random() * 500,
          easing: 'cubic-bezier(.3,.1,.7,1)',
          fill: 'both',
        }
      );
      fall.onfinish = () => bit.remove();
    }
  };

  const screen = root.getBoundingClientRect();
  /** The slide under a player's colour. */
  const under = part(root, 'question') ?? part(root, 'answer-slide');
  /** The player's place on it. */
  const circle = (seatId: string, percent: number): string => {
    const seat = seatIn(under, seatId);
    return circleAt(screen, seat?.getBoundingClientRect() ?? screen, percent);
  };

  switch (moment.kind) {
    case 'join':
      moment.seatIds.forEach((id, index) =>
        enter(
          seatIn(root, id),
          { transform: 'scale(0) rotate(-12deg)' },
          { duration: 380, delay: index * 130, easing: POP }
        )
      );
      break;
    case 'board': {
      const rules = part(root, 'rules');
      const wait = rules ? RULES_MS : 0;
      const shown = 'circle(150%)';
      move(
        rules,
        [
          { clipPath: shown, opacity: 1 },
          { clipPath: shown, opacity: 1, offset: 0.9 },
          { clipPath: shown, opacity: 0 },
        ],
        { duration: RULES_MS }
      );
      parts(root, 'key').forEach((key) => {
        const [row = 0, column = 0] = (key.dataset.cell ?? '')
          .split('.')
          .map(Number);
        enter(
          key,
          { transform: 'translateY(8vmin) scale(.5)', opacity: 0 },
          { duration: 420, delay: wait + (row + column) * 45, easing: POP }
        );
      });
      parts(root, 'rank').forEach((row, index) =>
        enter(
          row,
          { transform: 'translateX(20vmin)', opacity: 0 },
          { duration: 350, delay: wait + 200 + index * 30, easing: OUT }
        )
      );
      break;
    }
    case 'special':
    case 'open': {
      const key =
        moment.cell &&
        root.querySelector<HTMLElement>(
          `[data-cell="${moment.cell.theme}.${moment.cell.cell}"]`
        );
      const opened = part(
        root,
        moment.kind === 'special' ? 'special' : 'question'
      );
      if (key) {
        const from = insetTo(screen, key.getBoundingClientRect());
        move(
          key,
          [{ offset: 1, transform: 'translateY(1.3vmin)', boxShadow: 'none' }],
          { duration: 120, fill: 'both' }
        );
        move(
          opened,
          [
            { clipPath: from },
            { clipPath: 'inset(0px 0px 0px 0px round 0px)' },
          ],
          { duration: 420, delay: 120, easing: OUT }
        );
      } else {
        enter(opened, { opacity: 0 }, { duration: 250 });
      }
      if (moment.kind === 'special') {
        move(
          part(root, 'special-icon'),
          [0, -5, 5, -4, 3, 0].map((turn) => ({
            transform: `rotate(${turn}deg)`,
          })),
          { duration: 620, delay: 300 }
        );
        ['special-name', 'special-rule'].forEach((name, index) =>
          enter(
            part(root, name),
            { transform: 'translateY(5vmin)', opacity: 0 },
            { duration: 320, delay: 600 + index * 180, easing: OUT }
          )
        );
      }
      break;
    }
    case 'buzzer':
      parts(root, 'strip').forEach((seat, index) =>
        move(
          seat,
          [
            { transform: 'none' },
            { transform: 'translateY(-2.4vmin)' },
            { transform: 'none' },
          ],
          { duration: 360, delay: index * 28, easing: 'ease-out' }
        )
      );
      break;
    case 'press':
      move(
        part(root, 'press'),
        [
          { clipPath: circle(moment.seatId, 0) },
          { clipPath: circle(moment.seatId, WHOLE_SCREEN) },
        ],
        { duration: 320, easing: 'cubic-bezier(.3,0,.2,1)' }
      );
      enter(
        part(root, 'name'),
        { transform: 'scale(.6)' },
        { duration: 320, easing: POP }
      );
      break;
    case 'gift':
    case 'right': {
      const seat = seatIn(root, moment.seatId);
      enter(
        part(root, 'answer'),
        { transform: 'translateY(14vmin)', opacity: 0 },
        { duration: 420, easing: POP }
      );
      move(
        seat,
        [
          { transform: 'none' },
          { transform: 'translateY(-4vmin) scale(1.35)' },
          { transform: 'none' },
        ],
        { duration: 800, easing: OUT }
      );
      const { robbed = null, changed = null } =
        moment.kind === 'right' ? moment : {};
      const scores = changed ?? [moment, ...(robbed ? [robbed] : [])];
      for (const { seatId, from, to } of scores)
        countScore(seatIn(root, seatId), from, to);
      if (changed || moment.to > moment.from) confetti(26);
      break;
    }
    case 'wrong':
      move(
        part(root, 'name'),
        [0, -3, 3, -2, 2, 0].map((x) => ({
          transform: `translateX(${x}vmin)`,
        })),
        { duration: 280 }
      );
      move(
        part(root, 'drain'),
        [
          { clipPath: circle(moment.seatId, WHOLE_SCREEN) },
          { clipPath: circle(moment.seatId, 0) },
        ],
        { duration: 380, delay: 280, easing: 'cubic-bezier(.5,0,.8,.4)' }
      );
      countScore(seatIn(under, moment.seatId), moment.from, moment.to);
      break;
    case 'reveal':
      enter(
        part(root, 'answer'),
        { transform: 'translateY(14vmin)', opacity: 0 },
        { duration: 420, easing: OUT }
      );
      break;
    case 'roundEnd': {
      const rows = parts(root, 'row');
      rows.forEach((row, index) =>
        enter(
          row,
          { transform: 'translateY(6vmin)', opacity: 0 },
          {
            duration: 300,
            // From the last place up, and no slower with 30 players
            delay: (rows.length - 1 - index) * Math.min(70, 840 / rows.length),
            easing: OUT,
          }
        )
      );
      break;
    }
    case 'finished': {
      const steps = parts(root, 'podium');
      steps.forEach((step, index) =>
        enter(
          step,
          { transform: 'translateY(100%)' },
          {
            duration: 520,
            delay: 250 + (steps.length - 1 - index) * 480,
            easing: OUT,
          }
        )
      );
      timer = setTimeout(() => confetti(90), PODIUM_MS);
      break;
    }
  }

  return () => {
    clearTimeout(timer);
    running.forEach((animation) => animation.cancel());
    bits.forEach((bit) => bit.remove());
  };
};
