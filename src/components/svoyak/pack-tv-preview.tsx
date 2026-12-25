'use client';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import type { SvoyakText } from '@lib/svoyak-text';
import { KeyButton, SMALL_KEY } from './key-button';
import { QuestionText } from './question-text';

/** One question as large as the TV shows it, to be read from the sofa. */
export function PackTvPreview({
  heading,
  question,
  packs,
}: {
  heading: string;
  question: string;
  packs: SvoyakText['packs'];
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <KeyButton disabled={!question.trim()} className={SMALL_KEY}>
          {packs.showOnTv}
        </KeyButton>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="pine w-[min(96vw,calc(84dvh*16/9))] max-w-none gap-0 bg-background p-0 text-foreground sm:max-w-none"
      >
        <div className="@container-size aspect-video w-full">
          {/* The same padding and rows as the TV's question */}
          <div className="flex h-full flex-col p-[3cqmin]">
            <DialogTitle className="mb-[2cqmin] text-[4.6cqmin] leading-tight font-black break-words">
              {heading}
            </DialogTitle>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden px-[4cqmin] text-center text-balance break-words">
              <QuestionText>{question.trim()}</QuestionText>
            </div>
            <div className="h-[26cqmin] shrink-0" />
          </div>
        </div>
        <DialogClose asChild>
          <Button className="absolute right-3 bottom-3">{packs.close}</Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
