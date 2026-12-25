'use client';

import { useId, useState } from 'react';
import type { Language } from '@application/dtos/svoyak.dto';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import {
  clock,
  lengthOf,
  withEnd,
  withStart,
  type ClipRef,
} from '@lib/svoyak-clip-trim';
import type { SvoyakText } from '@lib/svoyak-text';
import type { ClipPlayback } from './clip-player';
import { KeyButton, LIGHT_FIELD, SMALL_KEY } from './key-button';

/** Only the handle takes the finger, so that both can lie on one line. */
const HANDLE =
  'pointer-events-none absolute inset-0 m-0 h-full w-full appearance-none bg-transparent outline-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-11 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:cursor-ew-resize [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-foreground [&::-webkit-slider-thumb]:bg-pine-handle [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-10 [&::-moz-range-thumb]:w-2.5 [&::-moz-range-thumb]:cursor-ew-resize [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-foreground [&::-moz-range-thumb]:bg-pine-handle focus-visible:[&::-webkit-slider-thumb]:ring-[3px] focus-visible:[&::-webkit-slider-thumb]:ring-ring focus-visible:[&::-moz-range-thumb]:ring-[3px] focus-visible:[&::-moz-range-thumb]:ring-ring';

/** Play, and which part plays: by the handles, by the player, or in numbers. */
export function ClipTrim({
  clipRef,
  duration,
  playback,
  onChange,
  language,
  texts,
}: {
  clipRef: ClipRef;
  /** Infinite when the file does not tell. */
  duration: number;
  playback: ClipPlayback;
  onChange: (ref: ClipRef) => void;
  language: Language;
  texts: SvoyakText['packs']['clips'];
}) {
  const { isPlaying, position, play, pause, seek } = playback;
  const length = lengthOf(duration);
  const from = clipRef.from ?? 0;
  const to = clipRef.to ?? length;
  const percent = (seconds: number) =>
    `${Math.min(100, (seconds / length) * 100)}%`;

  const setStart = (seconds: number) => {
    const next = withStart(clipRef, seconds, duration);
    onChange(next);
    if (!isPlaying) seek(next.from ?? 0);
  };
  const setEnd = (seconds: number) =>
    onChange(withEnd(clipRef, seconds, duration));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <KeyButton
          tone="plain"
          onClick={() => (isPlaying ? pause() : void play())}
          className={SMALL_KEY}
        >
          {isPlaying ? texts.pause : texts.play}
        </KeyButton>
        <p className="ml-auto font-semibold tabular-nums">
          {clock(from)}–
          {clipRef.to !== undefined || Number.isFinite(duration)
            ? clock(to)
            : '…'}
        </p>
      </div>
      {Number.isFinite(duration) ? (
        <div className="relative h-11">
          {/* As far in as the middle of a handle at its end */}
          <div className="absolute inset-x-[7px] top-1/2 h-2 -translate-y-1/2 rounded-full bg-input">
            <div
              className="absolute inset-y-0 rounded-full bg-primary"
              style={{ left: percent(from), width: percent(to - from) }}
            />
            <div
              className="absolute -inset-y-2 w-0.5 bg-foreground"
              style={{ left: percent(position) }}
            />
          </div>
          <input
            type="range"
            aria-label={texts.moveStart}
            min={0}
            max={length}
            step={0.1}
            value={from}
            onChange={({ target }) => setStart(Number(target.value))}
            // Where both meet, the one that can still move lies on top
            className={cn(HANDLE, from > length / 2 && 'z-10')}
          />
          <input
            type="range"
            aria-label={texts.moveEnd}
            min={0}
            max={length}
            step={0.1}
            value={to}
            onChange={({ target }) => setEnd(Number(target.value))}
            className={HANDLE}
          />
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <SecondsField
          label={texts.start}
          value={from}
          accepts={(seconds) => seconds < to}
          onChange={setStart}
          language={language}
        />
        <SecondsField
          label={texts.end}
          value={to}
          accepts={(seconds) => seconds > from && seconds <= length}
          onChange={setEnd}
          language={language}
        />
        <KeyButton
          tone="plain"
          onClick={() => setStart(position)}
          className={cn(SMALL_KEY, 'h-auto min-h-11 py-1.5')}
        >
          {texts.startHere}
        </KeyButton>
        <KeyButton
          tone="plain"
          onClick={() => setEnd(position)}
          className={cn(SMALL_KEY, 'h-auto min-h-11 py-1.5')}
        >
          {texts.endHere}
        </KeyButton>
      </div>
    </div>
  );
}

const SECONDS = /^\d+([.,]\d*)?$/;

/** What is typed counts at once if it fits, and is put right on leaving. */
function SecondsField({
  label,
  value,
  accepts,
  onChange,
  language,
}: {
  label: string;
  value: number;
  accepts: (seconds: number) => boolean;
  onChange: (seconds: number) => void;
  language: Language;
}) {
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const read = (text: string): number | null => {
    if (!SECONDS.test(text.trim())) return null;
    const seconds = Number(text.replace(',', '.'));
    return accepts(seconds) ? seconds : null;
  };
  const shown = value.toFixed(1);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={typed ?? (language === 'ru' ? shown.replace('.', ',') : shown)}
        inputMode="decimal"
        autoComplete="off"
        maxLength={8}
        aria-invalid={typed !== null && read(typed) === null}
        onChange={({ target }) => {
          setTyped(target.value);
          const seconds = read(target.value);
          if (seconds !== null) onChange(seconds);
        }}
        onBlur={() => setTyped(null)}
        className={cn(LIGHT_FIELD, 'h-11 text-base tabular-nums md:text-base')}
      />
    </div>
  );
}
