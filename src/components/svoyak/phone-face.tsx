import type { Language, PublicSeat } from '@application/dtos/svoyak.dto';
import type { ButtonTone } from '@hooks/use-svoyak-buzzer';
import { cn } from '@/lib/utils';
import { scoreText } from '@lib/svoyak-board';
import type { PhoneMessage } from '@lib/svoyak-phone-message';
import { svoyakText } from '@lib/svoyak-text';
import { messageSize } from '@lib/svoyak-tv-size';
import { LanguageSwitch } from './language-switch';
import { seatStyle } from './tv-seat-strip';

/** Dark on the player's colour, the language switch too. */
const FLOODED =
  'bg-(--pc) [--border:var(--pine-ink)] [--foreground:var(--pine-ink)] [--muted-foreground:var(--pine-ink)] [--primary-foreground:#fff] [--primary:var(--pine-ink)] [--ring:var(--pine-ink)]';

type PhoneFaceProps = {
  /** Undefined once the host removed this seat. */
  me: PublicSeat | undefined;
  message: PhoneMessage;
  tone: ButtonTone;
  /** The button test in the lobby. */
  isTest: boolean;
  /** What went wrong, under the button. */
  problem: string | null;
  language: Language;
  setLanguage: (language: Language) => void;
  /** `eventTime` is the pointer event's `timeStamp`. */
  onTouch: (eventTime: number) => void;
};

/** What a guest's phone looks like: name, score, and the button. */
export function PhoneFace({
  me,
  message,
  tone,
  isTest,
  problem,
  language,
  setLanguage,
  onTouch,
}: PhoneFaceProps) {
  const text = svoyakText[language];
  const isKey = tone === 'go';
  return (
    <main
      data-theme="pine"
      lang={language}
      style={me && seatStyle(me)}
      className={cn(
        'flex h-dvh flex-col gap-3 p-4 text-foreground select-none',
        me && tone === 'won' ? FLOODED : 'bg-background'
      )}
    >
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-lg font-bold">
            {me ? (
              <>
                <span
                  aria-hidden
                  className="size-3.5 shrink-0 rounded-full bg-(--pc)"
                />
                <span className="truncate">{me.name}</span>
              </>
            ) : null}
          </h1>
          {me ? (
            <p className="text-muted-foreground">
              {text.phone.score}:{' '}
              <span className="font-bold text-foreground tabular-nums">
                {scoreText(me.score)}
              </span>
            </p>
          ) : null}
        </div>
        <LanguageSwitch
          value={language}
          onChange={setLanguage}
          label={text.deviceLanguage}
        />
      </header>
      {/* All of it is the button, so a tap beside the round key counts too */}
      <button
        type="button"
        aria-disabled={!message.canTouch}
        // Faster than a click, which waits for the finger to leave
        onPointerDown={(event) => onTouch(event.nativeEvent.timeStamp)}
        // A keyboard or a screen reader clicks without a pointer
        onClick={(event) => {
          if (event.detail === 0) onTouch(event.nativeEvent.timeStamp);
        }}
        onContextMenu={(event) => event.preventDefault()}
        className={cn(
          'group flex min-h-0 flex-1 touch-none flex-col items-center justify-center gap-4 rounded-3xl p-1 text-center outline-none [-webkit-touch-callout:none] focus-visible:ring-4 focus-visible:ring-ring',
          // On a phone held sideways the words stand beside the key
          isKey && '[@media(max-height:26rem)]:flex-row'
        )}
      >
        <span aria-live="polite" className="contents">
          {isKey && !isTest ? null : (
            <span
              className={cn(
                'max-w-full leading-tight font-black tracking-tight text-balance break-words',
                isKey && 'text-3xl'
              )}
              style={
                isKey ? undefined : { fontSize: messageSize(message.title) }
              }
            >
              {message.title}
            </span>
          )}
          {isKey ? (
            <span
              data-m="buzzer"
              className="mb-5 flex size-[min(78vw,44dvh)] shrink-0 animate-in items-center justify-center rounded-full bg-(--pc) text-[min(19vw,12dvh)] leading-none font-black tracking-tight text-pine-ink shadow-[0_20px_0_color-mix(in_srgb,var(--pc)_70%,#000)] transition-[translate,box-shadow] duration-100 ease-[cubic-bezier(.2,1.5,.4,1)] zoom-in-40 group-active:translate-y-4 group-active:shadow-[0_4px_0_color-mix(in_srgb,var(--pc)_70%,#000)] motion-reduce:animate-none motion-reduce:transition-none"
            >
              {isTest ? text.phone.press : message.title}
            </span>
          ) : null}
          {message.detail ? (
            <span className="max-w-full text-xl text-balance break-words">
              {message.detail}
            </span>
          ) : null}
        </span>
      </button>
      <p role="status" className="min-h-6 text-center text-sm font-semibold">
        {problem}
      </p>
    </main>
  );
}
