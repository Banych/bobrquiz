'use client';

import type { ClipView } from '@application/dtos/svoyak-clip.dto';
import { LONG_QUESTION } from '@application/dtos/svoyak-pack.dto';
import type { AnswerLink } from '@application/dtos/svoyak.dto';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { linkTrouble } from '@lib/svoyak-answer-link';
import type { ClipRef } from '@lib/svoyak-clip-trim';
import type { SvoyakText } from '@lib/svoyak-text';
import { AnswerLinkView } from './answer-link';
import { ClipStage, useClipPlayback } from './clip-player';
import { KeyButton, SMALL_KEY } from './key-button';
import { QuestionText } from './question-text';

/** A question or an answer as large as the TV shows it, with its clip or link. */
export function PackTvPreview({
  label,
  heading,
  question,
  clip,
  clipRef,
  link: given,
  packs,
}: {
  /** On the button. */
  label: string;
  heading: string;
  /** The text of the slide: also an answer. */
  question: string;
  clip?: ClipView;
  clipRef?: ClipRef;
  /** Of an answer; a clip takes its place. */
  link?: AnswerLink;
  packs: SvoyakText['packs'];
}) {
  const text = question.trim();
  const link = given && !linkTrouble(given) ? given : null;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <KeyButton disabled={!text && !clip && !link} className={SMALL_KEY}>
          {label}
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
            {clip && clipRef ? (
              <ClipSlide
                key={clip.id}
                clip={clip}
                clipRef={clipRef}
                question={text}
                texts={packs.clips}
              />
            ) : link ? (
              <>
                <div className="flex min-h-0 flex-1 items-center justify-center">
                  <AnswerLinkView
                    link={link}
                    texts={packs.link}
                    className="text-[5cqmin]"
                  />
                </div>
                <SlideText>{text}</SlideText>
              </>
            ) : (
              <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden px-[4cqmin] text-center text-balance break-words">
                <QuestionText>{text}</QuestionText>
              </div>
            )}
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

/** Below a clip or a link. */
const SlideText = ({ children }: { children: string }) => (
  <p
    className={cn(
      children.length > LONG_QUESTION ? 'text-[3.2cqmin]' : 'text-[6cqmin]',
      'mt-[2cqmin] max-h-[30cqmin] shrink-0 overflow-hidden px-[4cqmin] text-center leading-tight font-extrabold text-balance break-words whitespace-pre-line'
    )}
  >
    {children}
  </p>
);

/** The clip large, the text below it. The chosen part starts by itself. */
function ClipSlide({
  clip,
  clipRef,
  question,
  texts,
}: {
  clip: ClipView;
  clipRef: ClipRef;
  question: string;
  texts: SvoyakText['packs']['clips'];
}) {
  const playback = useClipPlayback(clipRef, { autoPlay: true });
  const { isPlaying, isBroken } = playback;
  return (
    <>
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <ClipStage
          clip={clip}
          part={clipRef}
          playback={playback}
          broken={texts.cannotPlay}
        />
      </div>
      <SlideText>{question}</SlideText>
      {clip.kind === 'image' || isBroken ? null : (
        <div className="absolute bottom-3 left-3 flex flex-wrap gap-2">
          <Button
            onClick={() =>
              isPlaying ? playback.pause() : void playback.play()
            }
          >
            {isPlaying ? texts.pause : texts.play}
          </Button>
          <Button variant="outline" onClick={() => void playback.restart()}>
            {texts.fromStart}
          </Button>
        </div>
      )}
    </>
  );
}
