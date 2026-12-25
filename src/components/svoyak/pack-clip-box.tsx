'use client';

import { useRef, useState } from 'react';
import type { Language } from '@application/dtos/svoyak.dto';
import type { ClipView } from '@application/dtos/svoyak-clip.dto';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  isSameTarget,
  type ClipTarget,
  type PackClipsApi,
} from '@hooks/use-pack-clips';
import type { ClipRef } from '@lib/svoyak-clip-trim';
import { errorText, svoyakText, type SvoyakText } from '@lib/svoyak-text';
import { ClipMedia, useClipPlayback } from './clip-player';
import { ClipTrim } from './clip-trim';
import { ALERT, KeyButton, SMALL_KEY } from './key-button';

const BOX = 'space-y-3 rounded-2xl bg-background p-3 [--pine-key:white]';

/** The sound, video or picture of a question or of its answer. */
export function PackClipBox({
  target,
  clipRef,
  packClips,
  isStored,
  onChange,
  language,
}: {
  target: ClipTarget;
  clipRef: ClipRef | undefined;
  packClips: PackClipsApi;
  /** A file needs a saved pack. */
  isStored: boolean;
  onChange: (ref: ClipRef | undefined) => void;
  language: Language;
}) {
  const { packs } = svoyakText[language];
  const { clips, upload, notice } = packClips;
  const isQuestion = target.field === 'clip';
  const add = isQuestion ? packs.clips.add : packs.clips.addToAnswer;

  if (upload && isSameTarget(upload.target, target)) {
    return (
      <div className={BOX}>
        <UploadProgress packClips={packClips} language={language} />
      </div>
    );
  }
  const failed =
    notice?.errorCode && isSameTarget(notice.target, target) ? (
      <UploadResult packClips={packClips} language={language} />
    ) : null;
  const picker = (label: string) => (
    <ClipPicker
      label={label}
      packClips={packClips}
      onFile={(file) => void packClips.start(file, target)}
      // The same one again keeps its start and end
      onPick={({ id }) => id !== clipRef?.id && onChange({ id })}
      language={language}
    />
  );

  if (!clipRef) {
    return (
      <div className="space-y-3">
        {isStored ? (
          picker(add)
        ) : (
          <p className="text-sm font-semibold">
            {add}: {packs.saveFirst}
          </p>
        )}
        {failed}
      </div>
    );
  }
  const clip = clips.find(({ id }) => id === clipRef.id);
  const title = clip
    ? packs.clips[isQuestion ? 'question' : 'answer'][clip.kind]
    : packs.clips.fields[target.field];
  return (
    <section aria-label={title} className={BOX}>
      <h4 className="font-extrabold">{title}</h4>
      {clip ? (
        <>
          <p className="text-sm font-semibold break-words">
            {clip.name} · {packs.clips.size(clip.bytes)}
          </p>
          <ClipPlayer
            key={clip.id}
            clip={clip}
            clipRef={clipRef}
            onChange={onChange}
            language={language}
            texts={packs.clips}
          />
        </>
      ) : (
        <p className={ALERT}>{errorText(language, 'clipMissing')}</p>
      )}
      <div className="flex flex-wrap gap-x-2 gap-y-3">
        {picker(packs.replace)}
        <KeyButton
          tone="plain"
          onClick={() => onChange(undefined)}
          className={cn(SMALL_KEY, 'text-destructive')}
        >
          {packs.clips.takeOff}
        </KeyButton>
      </div>
      {failed}
    </section>
  );
}

function ClipPlayer({
  clip,
  clipRef,
  onChange,
  language,
  texts,
}: {
  clip: ClipView;
  clipRef: ClipRef;
  onChange: (ref: ClipRef) => void;
  language: Language;
  texts: SvoyakText['packs']['clips'];
}) {
  const playback = useClipPlayback(clipRef);
  const { duration, isBroken } = playback;
  return (
    <>
      {isBroken ? (
        <p role="status" className="font-semibold text-destructive">
          {texts.cannotPlay}
        </p>
      ) : null}
      <ClipMedia
        clip={clip}
        playback={playback}
        className="h-40 w-full overflow-hidden rounded-xl"
      />
      {clip.kind !== 'image' && duration && !isBroken ? (
        <ClipTrim
          clipRef={clipRef}
          duration={duration}
          playback={playback}
          onChange={onChange}
          language={language}
          texts={texts}
        />
      ) : null}
    </>
  );
}

/** A new file, or one that this pack has already. */
function ClipPicker({
  label,
  packClips: { clips: all, upload, removingId },
  onFile,
  onPick,
  language,
}: {
  label: string;
  packClips: PackClipsApi;
  onFile: (file: File) => void;
  onPick: (clip: ClipView) => void;
  language: Language;
}) {
  const { packs, cancel } = svoyakText[language];
  const input = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const clips = all.filter(({ id }) => id !== removingId);
  const isEmpty = clips.length === 0;
  const chooseFile = () => input.current?.click();
  return (
    <>
      {/* Outside the dialog, which closes before the file is chosen. Any video:
          the message about an iPhone's MOV helps more than a grey file */}
      <input
        ref={input}
        type="file"
        accept="image/*,audio/*,video/*"
        aria-label={label}
        className="hidden"
        onChange={({ target }) => {
          const file = target.files?.[0];
          // The same file may be chosen again
          target.value = '';
          if (file) onFile(file);
        }}
      />
      <KeyButton
        tone="plain"
        disabled={isEmpty && upload !== null}
        onClick={isEmpty ? chooseFile : () => setIsOpen(true)}
        className={SMALL_KEY}
      >
        {label}
      </KeyButton>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent showCloseButton={false} aria-describedby={undefined}>
          <DialogTitle>{packs.clips.choose}</DialogTitle>
          <KeyButton
            disabled={upload !== null}
            onClick={() => {
              setIsOpen(false);
              chooseFile();
            }}
            className="text-base"
          >
            {packs.clips.newFile}
          </KeyButton>
          {upload ? <p>{packs.clips.waitForUpload}</p> : null}
          <h3 className="font-extrabold">{packs.clips.alreadyHere}</h3>
          <ul className="max-h-[40dvh] space-y-1 overflow-y-auto">
            {clips.map((clip) => (
              <li key={clip.id}>
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onPick(clip);
                  }}
                  className="min-h-11 w-full rounded-md px-2 text-left break-words outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  <span className="font-semibold">{clip.name}</span> ·{' '}
                  {packs.clips.kinds[clip.kind]}, {packs.clips.size(clip.bytes)}
                </button>
              </li>
            ))}
          </ul>
          <KeyButton
            tone="plain"
            onClick={() => setIsOpen(false)}
            className="text-base"
          >
            {cancel}
          </KeyButton>
        </DialogContent>
      </Dialog>
    </>
  );
}

type UploadProps = { packClips: PackClipsApi; language: Language };

export function UploadProgress({
  packClips: { upload, cancel },
  language,
}: UploadProps) {
  const text = svoyakText[language];
  if (!upload) return null;
  const { name, percent, isStopping } = upload;
  const label = isStopping
    ? text.packs.clips.stopping
    : text.packs.clips.uploading(name, percent);
  return (
    <div className="space-y-2">
      <p className="font-semibold break-words tabular-nums">{label}</p>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-full bg-input"
      >
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${percent}%` }}
        />
      </div>
      <KeyButton
        tone="plain"
        disabled={isStopping}
        onClick={cancel}
        className={SMALL_KEY}
      >
        {text.cancel}
      </KeyButton>
    </div>
  );
}

/** Why a file is not where the host expects it. */
export function UploadResult({
  packClips: { notice, dismiss },
  language,
}: UploadProps) {
  const { packs } = svoyakText[language];
  if (!notice) return null;
  const { name, errorCode } = notice;
  return (
    <div className="space-y-2">
      <p
        role={errorCode ? 'alert' : 'status'}
        className={cn('break-words', errorCode ? ALERT : 'font-semibold')}
      >
        {errorCode
          ? `${packs.clips.failed(name)}. ${errorText(language, errorCode)}`
          : packs.clips.waiting(name)}
      </p>
      <KeyButton tone="plain" onClick={dismiss} className={SMALL_KEY}>
        {packs.close}
      </KeyButton>
    </div>
  );
}
