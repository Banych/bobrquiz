'use client';

import { useEffect, useState } from 'react';
import type { AnswerLink } from '@application/dtos/svoyak.dto';
import { cn } from '@/lib/utils';
import { shownLink } from '@lib/svoyak-answer-link';
import type { SvoyakText } from '@lib/svoyak-text';

/**
 * A video of YouTube, a picture, or a button that opens the page in a new tab.
 * Fills its parent. The text of the answer stands beside it, so nothing is lost
 * when the other site fails.
 */
export function AnswerLinkView({
  link,
  delayMs = 0,
  texts,
  className,
}: {
  link: AnswerLink;
  /** Before a video starts. */
  delayMs?: number;
  texts: SvoyakText['packs']['link'];
  /** The size of the button's text. */
  className?: string;
}) {
  const [isDelayed, setIsDelayed] = useState(delayMs > 0);
  const [isBroken, setIsBroken] = useState(false);
  useEffect(() => {
    if (!isDelayed) return;
    const timer = setTimeout(() => setIsDelayed(false), delayMs);
    return () => clearTimeout(timer);
  }, [isDelayed, delayMs]);

  const shown = shownLink(link);
  if (!shown) return null;
  if (shown.kind === 'youtube') {
    return isDelayed ? null : (
      <iframe
        src={shown.src}
        title={texts.video}
        allow="autoplay; encrypted-media; fullscreen"
        // YouTube refuses to play for a page that does not say who it is
        referrerPolicy="strict-origin-when-cross-origin"
        className="aspect-video h-full max-w-full rounded-[2cqmin] border-0"
      />
    );
  }
  if (shown.kind === 'image' && !isBroken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- any site's picture
      <img
        src={shown.url}
        alt={texts.picture}
        referrerPolicy="no-referrer"
        onError={() => setIsBroken(true)}
        className="max-h-full max-w-full object-contain"
      />
    );
  }
  return (
    <a
      href={shown.url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'max-w-full rounded-[0.5em] bg-primary px-[1em] py-[0.5em] text-center font-extrabold text-primary-foreground outline-none focus-visible:ring-[0.15em] focus-visible:ring-ring',
        className
      )}
    >
      {texts.open}
      <span className="block truncate text-[0.6em] font-semibold">
        {new URL(shown.url).hostname}
      </span>
    </a>
  );
}
