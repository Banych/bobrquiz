'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Language } from '@application/dtos/svoyak.dto';
import {
  MAX_CLIP_BYTES_PER_OWNER,
  type ClipView,
} from '@application/dtos/svoyak-clip.dto';
import type { PackContent } from '@application/dtos/svoyak-pack.dto';
import { cn } from '@/lib/utils';
import type { PackClipsApi } from '@hooks/use-pack-clips';
import { requestCode } from '@lib/svoyak-api';
import { clipUses, type CellPosition } from '@lib/svoyak-pack-edit';
import { errorText, svoyakText } from '@lib/svoyak-text';
import { ConfirmButton } from './confirm-button';
import { ALERT, LIGHT_CARD } from './key-button';

/** Every file of the pack, where it is used, and a way to delete the others. */
export function PackClipList({
  content,
  saved,
  packClips: { clips, usedBytes, removingId, remove },
  onSelect,
  language,
}: {
  content: PackContent;
  /** The server keeps what the stored pack uses. */
  saved: PackContent;
  packClips: PackClipsApi;
  onSelect: (position: CellPosition) => void;
  language: Language;
}) {
  const { packs, cancel } = svoyakText[language];
  const router = useRouter();
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const uses = clipUses(content);
  const savedUses = clipUses(saved);

  const removeClip = async (clip: ClipView) => {
    setErrorCode(null);
    try {
      await remove(clip);
      // Coming back to this page must not offer it again
      router.refresh();
    } catch (error) {
      setErrorCode(requestCode(error));
    }
  };
  const cellName = ({ round, theme, cell }: CellPosition): string => {
    const { name, cells } = content.rounds[round].themes[theme];
    return `${name || packs.theme(theme + 1)}, ${cells[cell].price || '?'}`;
  };

  return (
    <details className={cn(LIGHT_CARD, 'p-4')}>
      <summary className="min-h-8 cursor-pointer text-lg font-extrabold">
        {packs.clips.list(clips.length)}
      </summary>
      <div className="space-y-3 pt-3">
        <p>{packs.clips.space(usedBytes, MAX_CLIP_BYTES_PER_OWNER)}</p>
        <p role="alert" className={ALERT}>
          {errorCode ? errorText(language, errorCode) : null}
        </p>
        <ul className="divide-y">
          {clips.map((clip) => {
            const usedIn = uses.get(clip.id) ?? [];
            return (
              <li
                key={clip.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
              >
                <div className="min-w-0 flex-1 basis-60">
                  <p className="break-words">
                    <span className="font-semibold">{clip.name}</span> ·{' '}
                    {packs.clips.kinds[clip.kind]},{' '}
                    {packs.clips.size(clip.bytes)}
                  </p>
                  {usedIn.length > 0 ? (
                    <p>
                      {packs.clips.usedIn}
                      {usedIn.map((position) => (
                        <button
                          key={Object.values(position).join('.')}
                          type="button"
                          onClick={() => onSelect(position)}
                          className="min-h-11 rounded-md px-2 font-semibold underline outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                        >
                          {cellName(position)}
                        </button>
                      ))}
                    </p>
                  ) : (
                    <p>{packs.clips.unused}</p>
                  )}
                </div>
                {usedIn.length === 0 && savedUses.has(clip.id) ? (
                  <p className="font-semibold">{packs.saveFirst}</p>
                ) : null}
                {usedIn.length === 0 && !savedUses.has(clip.id) ? (
                  <ConfirmButton
                    label={packs.confirmRemove}
                    aria-label={packs.clips.remove(clip.name)}
                    title={packs.clips.remove(clip.name)}
                    detail={packs.clips.removeDetail}
                    confirm={packs.confirmRemove}
                    cancel={cancel}
                    disabled={removingId !== null}
                    onConfirm={() => void removeClip(clip)}
                    className="h-11 rounded-xl text-base font-bold text-destructive"
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </details>
  );
}
