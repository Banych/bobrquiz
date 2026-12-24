import type { PressResult } from '@application/dtos/svoyak.dto';

/**
 * One phone's buzzer: when it saw the opening, and whether it may press.
 * Pure; every time is `performance.now()` of that phone.
 */
export type BuzzerClock = {
  openingId: string | null;
  /** When the screen showed this opening. */
  seenAt: number;
  blockedUntil: number;
  pressedOpening: string | null;
};

/** A press before the buzzer is open blocks the phone for this long. */
export const EARLY_BLOCK_MS = 2000;
/** The server refuses more. */
const MAX_REACTION_MS = 600_000;
/** An event's time further back than this comes from another clock. */
const MAX_EVENT_DELAY_MS = 5000;

export const idleClock: BuzzerClock = {
  openingId: null,
  seenAt: 0,
  blockedUntil: 0,
  pressedOpening: null,
};

export function seeOpening(
  c: BuzzerClock,
  openingId: string | null,
  now: number
): BuzzerClock {
  return c.openingId === openingId ? c : { ...c, openingId, seenAt: now };
}

export function touch(
  c: BuzzerClock,
  now: number
): {
  clock: BuzzerClock;
  send: { openingId: string; reactionMs: number } | null;
} {
  if (now < c.blockedUntil) return { clock: c, send: null };
  // A touch from before the opening was on the screen is early too
  if (c.openingId === null || now < c.seenAt) {
    return { clock: { ...c, blockedUntil: now + EARLY_BLOCK_MS }, send: null };
  }
  if (c.pressedOpening === c.openingId) return { clock: c, send: null };
  return {
    clock: { ...c, pressedOpening: c.openingId },
    send: {
      openingId: c.openingId,
      reactionMs: Math.min(Math.round(now - c.seenAt), MAX_REACTION_MS),
    },
  };
}

/** The press of `openingId` never reached the server: allow another one. */
export function releasePress(c: BuzzerClock, openingId: string): BuzzerClock {
  return c.pressedOpening === openingId ? { ...c, pressedOpening: null } : c;
}

/**
 * The server answered. A press that came after the opening was over is not
 * stored, and Undo can bring the same opening back: this phone must be able to
 * press then. Repeating a stored one changes nothing.
 */
export const afterPress = (
  c: BuzzerClock,
  openingId: string,
  result: PressResult['result']
): BuzzerClock => (result === 'closed' ? releasePress(c, openingId) : c);

/** When the finger touched, even if the page was too busy to notice at once. */
export const pressTime = (eventTime: number, now: number): number =>
  eventTime > 0 && eventTime <= now && now - eventTime < MAX_EVENT_DELAY_MS
    ? eventTime
    : now;
