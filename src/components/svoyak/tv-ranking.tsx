import type { PublicView } from '@application/dtos/svoyak.dto';
import { cn } from '@/lib/utils';
import { rankSeats, scoreText } from '@lib/svoyak-board';
import type { SvoyakText } from '@lib/svoyak-text';
import { fitText } from '@lib/svoyak-tv-size';
import { SeatStrip, seatStyle } from './tv-seat-strip';

type GameProps = { game: PublicView; text: SvoyakText };

const TITLE = 'mb-[2vmin] shrink-0 text-[4.6vmin] leading-tight font-black';

/** Between rounds: everybody, in one or two columns. */
export function TvTable({ game, text }: GameProps) {
  const seats = rankSeats(game.seats);
  const rows = Math.max(6, Math.ceil(seats.length / 2));
  return (
    <div className="absolute inset-0 flex flex-col p-[3vmin]">
      <h1 className={TITLE}>{text.tv.roundOver}</h1>
      <ol
        className={cn(
          'grid min-h-0 flex-1 auto-cols-fr grid-flow-col gap-x-[5vmin] gap-y-[1vmin]',
          rows > 10
            ? 'text-[2.8vmin]'
            : rows > 6
              ? 'text-[3.6vmin]'
              : 'text-[5vmin]'
        )}
        style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
      >
        {seats.map((seat) => (
          <li
            key={seat.id}
            data-m="row"
            style={seatStyle(seat)}
            className="flex min-w-0 items-center gap-[2vmin] border-b-[0.9vmin] border-(--pc) leading-tight font-extrabold"
          >
            <span className="w-[1.4em] shrink-0 tabular-nums opacity-75">
              {seat.place}
            </span>
            <span className="min-w-0 flex-1 truncate">{seat.name}</span>
            <span className="tabular-nums">{scoreText(seat.score)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

const STEPS = ['h-[92%]', 'h-[62%]', 'h-[44%]'];
/** The first in the middle; read aloud, they stay in order. */
const ORDER = ['order-2', 'order-1', 'order-3'];

/** The end: three on the podium, the others below. */
export function TvPodium({ game, text }: GameProps) {
  const seats = rankSeats(game.seats);
  const rest = seats.slice(3);
  return (
    <div className="absolute inset-0 flex flex-col p-[3vmin]">
      <h1 className={TITLE}>{text.tv.finalTable}</h1>
      <ol className="mx-auto grid min-h-0 w-[72vw] flex-1 auto-cols-fr grid-flow-col items-end gap-[1.4vmin] overflow-hidden">
        {seats.slice(0, 3).map((seat, index) => (
          <li
            key={seat.id}
            data-m="podium"
            style={seatStyle(seat)}
            className={cn(
              // Equal scores share a place, and so a height
              'min-w-0 rounded-t-[3vmin] bg-(--pc) px-[1vmin] pt-[2vmin] text-center text-[5vmin] leading-tight text-pine-ink',
              STEPS[seat.place - 1],
              ORDER[index]
            )}
          >
            <span
              className="line-clamp-3 font-black break-words"
              // A long name takes more lines instead of tiny letters
              style={{ fontSize: `max(3.4vmin, ${fitText(seat.name, 8, 21)})` }}
            >
              {seat.name}
            </span>
            <span className="block font-semibold tabular-nums">
              {scoreText(seat.score)}
            </span>
            <span className="block text-[3.5vmin] opacity-75">
              {seat.place}
            </span>
          </li>
        ))}
      </ol>
      {rest.length > 0 ? (
        <div className="pt-[2vmin]">
          <SeatStrip seats={rest} label={text.scores} />
        </div>
      ) : null}
    </div>
  );
}
