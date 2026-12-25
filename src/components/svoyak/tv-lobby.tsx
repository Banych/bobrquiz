import { QRCodeSVG } from 'qrcode.react';
import type { PublicView } from '@application/dtos/svoyak.dto';
import { cn } from '@/lib/utils';
import type { SvoyakText } from '@lib/svoyak-text';
import { seatStyle } from './tv-seat-strip';

type GameProps = { game: PublicView; text: SvoyakText };

/** Shown only after a click, so `window` is there. */
const joinPageUrl = (): string => `${window.location.origin}/svoyak`;

export function JoinQr({
  game,
  text,
  className,
}: GameProps & { className: string }) {
  return (
    <QRCodeSVG
      value={`${joinPageUrl()}?code=${encodeURIComponent(game.joinCode)}`}
      title={text.tv.qr}
      marginSize={2}
      fgColor="#0d4f4a"
      className={className}
    />
  );
}

export function TvLobby({ game, text }: GameProps) {
  const isCrowded = game.seats.length > 14;
  return (
    <div className="absolute inset-0 grid grid-cols-[min(62vmin,34vw)_minmax(0,1fr)] items-center gap-[7vmin] p-[3vmin]">
      <div className="rounded-[2.4vmin] bg-white p-[1vmin]">
        <JoinQr game={game} text={text} className="h-auto w-full" />
      </div>
      <div className="flex max-h-full min-h-0 flex-col">
        <p className="text-[4.2vmin] leading-tight">
          {text.tv.scan}{' '}
          <span className="font-bold">
            {joinPageUrl().replace(/^https?:\/\//, '')}
          </span>
        </p>
        <p className="mt-[2vmin] text-[3vmin] text-muted-foreground">
          {text.tv.code}
        </p>
        <h1 className="text-[min(23vmin,13vw)] leading-none font-black tracking-wide">
          {game.joinCode}
        </h1>
        {game.seats.length === 0 ? (
          <p className="mt-[3vmin] text-[4vmin]">{text.tv.nobodyYet}</p>
        ) : (
          <ul className="mt-[3vmin] flex min-h-0 flex-wrap content-start gap-[1.4vmin] overflow-hidden">
            {game.seats.map((seat) => (
              <li
                key={seat.id}
                data-seat={seat.id}
                style={seatStyle(seat)}
                className={cn(
                  'flex gap-[1vmin] rounded-[1.6vmin] bg-(--pc) font-extrabold text-pine-ink',
                  isCrowded
                    ? 'max-w-[calc((100%-4.2vmin)/4)] px-[1.6vmin] py-[0.5vmin] text-[2.6vmin] leading-tight'
                    : 'max-w-[calc((100%-1.4vmin)/2)] px-[2.4vmin] py-[0.8vmin] text-[3.8vmin] leading-tight'
                )}
              >
                <span className="truncate">{seat.name}</span>
                {seat.tested ? (
                  <>
                    <span aria-hidden>✓</span>
                    <span className="sr-only"> — {text.tv.tested}</span>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
