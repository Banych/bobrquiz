import type { PublicView } from '@application/dtos/svoyak.dto';
import { cn } from '@/lib/utils';
import { rankSeats, scoreText } from '@lib/svoyak-board';
import { roundRules, type SvoyakText } from '@lib/svoyak-text';
import { priceSize } from '@lib/svoyak-tv-size';
import { JoinQr } from './tv-lobby';
import { seatStyle } from './tv-seat-strip';

/** A longer list needs the whole height. */
const MAX_SEATS_BESIDE_QR = 14;

/** Themes have up to 80 letters, and a row of 8 is low. */
const themeSize = ({ length }: string, isTall: boolean): string => {
  if (length > 48) return 'text-[2.2vmin]';
  return isTall || length > 28 ? 'text-[2.8vmin]' : 'text-[4.3vmin]';
};

export function TvBoard({
  game,
  text,
}: {
  game: PublicView;
  text: SvoyakText;
}) {
  const chooser = game.seats.find(({ id }) => id === game.chooser);
  const rules = roundRules(game, text);
  const columns = Math.max(1, ...game.board.map(({ cells }) => cells.length));
  // The usual 6 × 5 board gets the large sizes; the biggest is 8 × 8
  const isTall = game.board.length > 6;
  return (
    <div className="absolute inset-0 flex flex-col p-[3vmin]">
      <header className="mb-[2vmin] flex items-baseline justify-between gap-[4vmin] text-[3.6vmin] leading-tight">
        <h1 className="shrink-0 text-[4.6vmin] font-black">
          {text.tv.round(game.roundNumber, game.roundCount)}
          {rules.map(({ short }) => ` · ${short}`)}
          {/* Without motion the rules never fill the screen */}
          {rules.map(({ name, rule }) => (
            <span
              key={name}
              className="sr-only text-[2.8vmin] font-semibold motion-reduce:not-sr-only motion-reduce:block"
            >
              {` ${rule}`}
            </span>
          ))}
        </h1>
        {chooser ? (
          <p className="min-w-0 truncate font-semibold">
            {text.tv.chooses(chooser.name)}
          </p>
        ) : null}
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_23vw] gap-[3vmin]">
        <div
          role="table"
          className="grid min-h-0 gap-x-[1.3vmin] gap-y-[1.5vmin]"
          style={{
            gridTemplateColumns: `20vw repeat(${columns}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${game.board.length}, minmax(0, 1fr))`,
          }}
        >
          {game.board.map(({ theme, cells }, row) => (
            <div key={row} role="row" className="contents">
              <div
                role="rowheader"
                className={cn(
                  // `cn` drops a line height that stands before a size
                  themeSize(theme, isTall),
                  'flex min-w-0 items-center overflow-hidden leading-[1.05] font-extrabold hyphens-auto'
                )}
              >
                <span className="min-w-0 break-words">{theme}</span>
              </div>
              {Array.from({ length: columns }, (_, column) => {
                const cell = cells[column];
                if (!cell) return <div key={column} role="cell" />;
                return (
                  <div
                    key={column}
                    role="cell"
                    data-m="key"
                    data-cell={`${row}.${column}`}
                    style={{ fontSize: priceSize(game.board, columns) }}
                    className={cn(
                      'mb-[1.3vmin] grid min-h-0 min-w-0 place-items-center rounded-[2.2vmin] leading-none font-black tabular-nums',
                      cell.used
                        ? 'translate-y-[1.3vmin] bg-pine-down'
                        : 'bg-primary text-primary-foreground shadow-[0_1.3vmin_0_var(--pine-edge)]'
                    )}
                  >
                    {cell.used ? null : cell.price}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="flex min-h-0 flex-col justify-between gap-[2vmin]">
          <section aria-label={text.scores} className="min-h-0 overflow-hidden">
            <RankedList game={game} />
          </section>
          {/* For a late guest, or a phone that lost its page */}
          {game.seats.length > MAX_SEATS_BESIDE_QR ? null : (
            <div className="flex shrink-0 items-center gap-[2vmin]">
              <JoinQr
                game={game}
                text={text}
                className="size-[15vmin] shrink-0 rounded-[1.4vmin]"
              />
              <p className="min-w-0 text-[2.2vmin] text-muted-foreground">
                {text.tv.code}
                <br />
                <span className="text-[5vmin] leading-tight font-black tracking-wide text-foreground">
                  {game.joinCode}
                </span>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function RankedList({ game }: { game: PublicView }) {
  const isLong = game.seats.length > MAX_SEATS_BESIDE_QR;
  return (
    <ol className={isLong ? 'space-y-[0.3vmin]' : 'space-y-[0.6vmin]'}>
      {rankSeats(game.seats).map((seat) => (
        <li
          key={seat.id}
          data-m="rank"
          style={seatStyle(seat)}
          className={cn(
            'flex items-center gap-[1.2vmin] rounded-[1.6vmin] px-[1.2vmin]',
            isLong
              ? 'text-[2vmin] leading-tight'
              : game.seats.length > 10
                ? 'py-[0.4vmin] text-[2.8vmin] leading-tight'
                : 'py-[0.4vmin] text-[3.2vmin]',
            seat.id === game.chooser && 'bg-(--pc) font-bold text-pine-ink'
          )}
        >
          <span className="w-[1.3em] shrink-0 text-right tabular-nums opacity-75">
            {seat.place}
          </span>
          <span
            className={cn(
              'size-[0.8em] shrink-0 rounded-full',
              seat.id === game.chooser ? 'bg-pine-ink' : 'bg-(--pc)'
            )}
          />
          <span className="min-w-0 flex-1 truncate">{seat.name}</span>
          <span className="font-bold tabular-nums">
            {scoreText(seat.score)}
          </span>
        </li>
      ))}
    </ol>
  );
}
