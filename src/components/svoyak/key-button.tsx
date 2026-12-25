import type { ComponentProps } from 'react';
import type { PublicSeat } from '@application/dtos/svoyak.dto';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { seatStyle } from './tv-seat-strip';

const TONES = {
  /** The one to tap next. On dark pine it looks like a plain one. */
  main: 'bg-primary text-primary-foreground hover:bg-primary [--side:var(--pine-main-edge)]',
  plain:
    'bg-pine-key text-pine-key-ink hover:bg-pine-key [--side:var(--pine-edge)]',
  good: 'bg-pine-good text-pine-ink hover:bg-pine-good [--side:var(--pine-good-edge)]',
  danger:
    'bg-destructive text-pine-danger-ink hover:bg-destructive [--side:var(--pine-danger-edge)]',
} as const;

const SEAT_TONE =
  'bg-(--pc) text-pine-ink hover:bg-(--pc) [--side:color-mix(in_srgb,var(--pc)_70%,#000)]';

type KeyButtonProps = Omit<ComponentProps<typeof Button>, 'variant'> & {
  tone?: keyof typeof TONES;
  /** In this player's colour, instead of the tone's. */
  seat?: Pick<PublicSeat, 'color'>;
};

/** A thick key, as on the TV's board: it goes down under the finger. */
export function KeyButton({
  tone = 'main',
  seat,
  className,
  style,
  ...button
}: KeyButtonProps) {
  return (
    <Button
      style={seat ? { ...seatStyle(seat), ...style } : style}
      className={cn(
        'h-14 rounded-2xl text-lg leading-tight font-extrabold whitespace-normal shadow-[0_5px_0_var(--side)] transition-[translate,box-shadow] active:translate-y-1 active:shadow-[0_1px_0_var(--side)] motion-reduce:transition-none',
        seat ? SEAT_TONE : TONES[tone],
        className
      )}
      {...button}
    />
  );
}

/** A smaller key, for the pack editor. */
export const SMALL_KEY = 'h-11 rounded-xl text-base font-bold';

/** A white box to type in, on the dark background. */
export const FIELD =
  'h-14 rounded-2xl border-0 bg-white font-bold text-pine-ink selection:bg-pine-ink selection:text-white focus-visible:ring-4';

/** The same on the light one. */
export const LIGHT_FIELD = 'rounded-xl border-2 bg-white font-semibold';

/** A white area of the light screens. A plain key on it is pale, to stand out. */
export const LIGHT_CARD = 'rounded-2xl bg-card [--pine-key:var(--background)]';

/** What went wrong. The red is too dark to be text on the dark background. */
export const ALERT =
  'rounded-xl bg-destructive px-3 py-2 text-center font-semibold text-pine-danger-ink empty:hidden';

/** The colour of a player, beside the name. */
export function SeatDot({ seat }: { seat: Pick<PublicSeat, 'color'> }) {
  return (
    <span
      aria-hidden
      style={seatStyle(seat)}
      className="inline-block size-3.5 shrink-0 rounded-full bg-(--pc)"
    />
  );
}
