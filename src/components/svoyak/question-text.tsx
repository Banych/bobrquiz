import { LONG_QUESTION } from '@application/dtos/svoyak-pack.dto';
import { cn } from '@/lib/utils';

const SHORT_QUESTION = 60;
const VERY_LONG_QUESTION = 500;

const sizeFor = (length: number): string => {
  if (length > VERY_LONG_QUESTION) return 'text-[3.2cqmin]';
  if (length > LONG_QUESTION) return 'text-[4.5cqmin]';
  return length > SHORT_QUESTION ? 'text-[7cqmin]' : 'text-[10cqmin]';
};

/**
 * A question on the TV and in the editor's preview of it. The sizes follow the
 * nearest container, which on the TV is the screen itself.
 */
export function QuestionText({ children }: { children: string }) {
  return (
    <span
      className={cn(
        sizeFor(children.length),
        'block max-w-full leading-tight font-extrabold whitespace-pre-line'
      )}
    >
      {children}
    </span>
  );
}
