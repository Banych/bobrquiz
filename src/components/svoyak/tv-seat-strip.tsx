import type { CSSProperties } from 'react';
import type { PublicSeat } from '@application/dtos/svoyak.dto';
import { cn } from '@/lib/utils';
import { scoreText } from '@lib/svoyak-board';
import { seatColor } from '@lib/svoyak-color';
import { stripColumns } from '@lib/svoyak-tv-size';

/** The player's colour, as `--pc`. */
export const seatStyle = (seat: Pick<PublicSeat, 'color'>): CSSProperties =>
  ({ '--pc': seatColor(seat.color) }) as CSSProperties;

type SeatStripProps = {
  seats: (PublicSeat & { place?: number })[];
  label: string;
  /** On a player's colour, where only that player stands out. */
  winnerId?: string;
};

/** Everybody's name and score along the bottom of the TV. */
export function SeatStrip({ seats, label, winnerId }: SeatStripProps) {
  const columns = stripColumns(seats.length);
  return (
    <ul
      aria-label={label}
      className={cn(
        seats.length > 12 ? 'text-[2vmin]' : 'text-[2.4vmin]',
        'grid shrink-0 justify-center gap-[0.8vmin] text-center leading-tight'
      )}
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 14vw))` }}
    >
      {seats.map((seat) => (
        <li
          key={seat.id}
          data-m="strip"
          data-seat={seat.id}
          style={seatStyle(seat)}
          className={cn(
            'min-w-0 border-t-[1vmin] px-[0.3vmin] py-[0.6vmin] font-semibold',
            winnerId === undefined ? 'border-(--pc)' : 'border-pine-ink/30',
            seat.id === winnerId && 'border-pine-ink bg-pine-ink text-white'
          )}
        >
          <span className="block truncate">
            {seat.place === undefined ? null : `${seat.place}. `}
            {seat.name}
          </span>
          <span
            data-m="score"
            className="block text-[1.15em] font-bold tabular-nums"
          >
            {scoreText(seat.score)}
          </span>
        </li>
      ))}
    </ul>
  );
}
