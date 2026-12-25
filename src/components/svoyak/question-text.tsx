import { LONG_QUESTION } from '@application/dtos/svoyak-pack.dto';
import { cn } from '@/lib/utils';

const VERY_LONG_QUESTION = 500;

const sizeFor = (length: number): string => {
  if (length > VERY_LONG_QUESTION) return 'text-[3.2cqmin]';
  return length > LONG_QUESTION ? 'text-[4.5cqmin]' : 'text-[7cqmin]';
};

/**
 * A question on the TV and in the editor's preview of it. The sizes follow the
 * nearest container, which on the TV is the screen itself.
 */
export function QuestionText({ children }: { children: string }) {
  return (
    <span
      className={cn(
        'block max-w-full leading-tight font-semibold whitespace-pre-line',
        sizeFor(children.length)
      )}
    >
      {children}
    </span>
  );
}
