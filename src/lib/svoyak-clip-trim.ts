import type { PackContent } from '@application/dtos/svoyak-pack.dto';

/** Which part of a clip plays: `from` and `to` in tenths of a second. */
export type ClipRef = NonNullable<
  PackContent['rounds'][number]['themes'][number]['cells'][number]['clip']
>;

/** The longest that a pack can hold, for a file that doesn't tell its length. */
const MAX_SECONDS = 86_400;
const STEP = 0.1;

export const toTenths = (seconds: number): number =>
  Math.round(seconds * 10) / 10;

/** The last tenth inside the file. */
export const lengthOf = (duration: number): number =>
  Math.min(Math.floor(duration * 10) / 10, MAX_SECONDS);

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(value, max));

/** The whole file needs no numbers. */
const refOf = (id: string, from: number, to: number | undefined): ClipRef => ({
  id,
  ...(from > 0 && { from }),
  ...(to !== undefined && { to }),
});

/** Moves the start, at the latest to just before the end. */
export const withStart = (
  { id, to }: ClipRef,
  seconds: number,
  duration: number
): ClipRef => {
  const latest = toTenths((to ?? lengthOf(duration)) - STEP);
  return refOf(id, clamp(toTenths(seconds), 0, Math.max(0, latest)), to);
};

/** Moves the end, at the earliest to just after the start. */
export const withEnd = (
  { id, from = 0 }: ClipRef,
  seconds: number,
  duration: number
): ClipRef => {
  const length = lengthOf(duration);
  const to = clamp(toTenths(seconds), toTenths(from + STEP), length);
  return refOf(id, from, to >= length ? undefined : to);
};

/** 72.4 is "1:12". */
export const clock = (seconds: number): string => {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};
