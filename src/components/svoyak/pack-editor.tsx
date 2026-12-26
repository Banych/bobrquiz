'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Language } from '@application/dtos/svoyak.dto';
import type { PackClips } from '@application/dtos/svoyak-clip.dto';
import {
  MAX_CELLS,
  MAX_NAME,
  MAX_ROUNDS,
  MAX_THEMES,
  packText,
  readPack,
  type PackContent,
} from '@application/dtos/svoyak-pack.dto';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import {
  isSameTarget,
  usePackClips,
  type ClipField,
  type PackClipsApi,
} from '@hooks/use-pack-clips';
import { usePageTitle, useSvoyakLanguage } from '@hooks/use-svoyak-language';
import { packPath, postSvoyak, requestCode, sendSvoyak } from '@lib/svoyak-api';
import {
  addRound,
  capitalized,
  changeCell,
  changeRound,
  isSamePosition,
  newPack,
  positionOf,
  removeCell,
  removeRound,
  uncheckedCells,
  withKeptExtras,
  type CellPosition,
} from '@lib/svoyak-pack-edit';
import { errorText, svoyakText, type SvoyakText } from '@lib/svoyak-text';
import { ConfirmButton } from './confirm-button';
import {
  ALERT,
  KeyButton,
  LIGHT_CARD,
  LIGHT_FIELD,
  SMALL_KEY,
} from './key-button';
import { LanguageSwitch } from './language-switch';
import { NewGameButton } from './new-game-button';
import { PackCellForm } from './pack-cell-form';
import { UploadProgress, UploadResult } from './pack-clip-box';
import { PackClipList } from './pack-clip-list';
import { PackPaste } from './pack-paste';
import { PackProblems } from './pack-problems';
import { PackRoundGrid } from './pack-round-grid';
import { PackWarnings } from './pack-warnings';

type PackEditorProps = {
  /** Null for a pack that is not saved yet. */
  packId: string | null;
  /** Null for a new one. */
  savedContent: PackContent | null;
  savedClips: PackClips;
  initialLanguage: Language;
};

/** A pack of questions: the board of each round, one cell at a time. */
export function PackEditor({
  packId,
  savedContent,
  savedClips,
  initialLanguage,
}: PackEditorProps) {
  const router = useRouter();
  const { language, setLanguage } = useSvoyakLanguage(initialLanguage);
  const text = svoyakText[language];
  const { packs } = text;
  usePageTitle(`${packs.pageTitle} — ${text.gameName}`);

  const [saved, setSaved] = useState<PackContent>(
    () => savedContent ?? emptyPack(svoyakText[initialLanguage].packs)
  );
  const [content, setContent] = useState(saved);
  const [pasteText, setPasteText] = useState('');
  /** This pack as text, when the host asked to see it: nothing to lose. */
  const [shownText, setShownText] = useState('');
  const [round, setRound] = useState(0);
  const [selected, setSelected] = useState<CellPosition | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const packClips = usePackClips(packId, savedClips, (clip, target) => {
    // Coming back to this page must not show the clips as they were
    router.refresh();
    // Changing a cell that is out of sight would go unnoticed
    if (!target || !isSamePosition(selected, target.position)) return false;
    setContent((now) =>
      changeCell(now, target.position, { [target.field]: { id: clip.id } })
    );
    return true;
  });
  const isUploading = packClips.upload !== null;

  // A big pack must not slow the typing down
  const shownContent = useDeferredValue(content);
  const { content: readable, problems } = useMemo(
    () => readPack(JSON.stringify(shownContent)),
    [shownContent]
  );
  const isChanged = content !== saved;
  // Pasted or corrected, but not in the editor: Save would leave it behind
  const isDraft = pasteText.trim() !== '' && pasteText !== shownText;
  const maySave =
    !isBusy &&
    !isDraft &&
    (isChanged || packId === null) &&
    shownContent === content &&
    readable !== null;
  const mayLose = isChanged || isDraft || isUploading;
  useLeaveWarning(mayLose);

  const select = (position: CellPosition | null) => {
    if (position) setRound(position.round);
    setSelected(position);
  };
  /** After cells moved or went, a file on its way has no place to go to. */
  const deselect = () => {
    packClips.detach();
    setSelected(null);
  };
  const showRound = (index: number) => {
    setRound(index);
    setSelected(null);
  };

  const send = async (request: () => Promise<'leaving' | 'staying'>) => {
    setIsBusy(true);
    setErrorCode(null);
    try {
      // Stays disabled: the next page is on its way, and a second tap would
      // save a second pack
      if ((await request()) === 'leaving') return;
    } catch (error) {
      setErrorCode(requestCode(error));
    }
    setIsBusy(false);
  };
  const save = () =>
    send(async () => {
      const json = JSON.stringify(content);
      if (packId) {
        await sendSvoyak('PUT', packPath(packId), { json });
        setSaved(content);
        // The list of packs shows the title and the mistakes
        router.refresh();
        return 'staying';
      }
      const created = await postSvoyak<{ packId: string }>(
        '/api/svoyak/packs',
        { json }
      );
      setSaved(content);
      router.replace(`/host/svoyak/packs/${created.packId}`);
      return 'leaving';
    });
  const remove = (id: string) =>
    send(async () => {
      await sendSvoyak('DELETE', packPath(id), {});
      router.push('/host/svoyak');
      router.refresh();
      return 'leaving';
    });

  const current = content.rounds[round];
  return (
    <main
      data-theme="pine-light"
      lang={language}
      className="mx-auto min-h-dvh max-w-6xl space-y-6 px-4 py-6"
    >
      <header className="flex items-center justify-between gap-3">
        {mayLose ? (
          <ConfirmButton
            label={packs.back}
            title={packs.leaveTitle}
            detail={isUploading ? packs.clips.leaveDetail : packs.leaveDetail}
            confirm={packs.leave}
            cancel={text.cancel}
            onConfirm={() => router.push('/host/svoyak')}
            className={SMALL_KEY}
          />
        ) : (
          <KeyButton asChild tone="plain" className={SMALL_KEY}>
            <Link href="/host/svoyak">{packs.back}</Link>
          </KeyButton>
        )}
        <LanguageSwitch
          value={language}
          onChange={setLanguage}
          label={text.deviceLanguage}
        />
      </header>

      {/* What is typed while a save is on its way could get lost */}
      <fieldset disabled={isBusy} className="min-w-0 space-y-6">
        <div className="space-y-1.5">
          <Label htmlFor="pack-title">{packs.titleLabel}</Label>
          <Input
            id="pack-title"
            value={content.title}
            maxLength={MAX_NAME}
            aria-invalid={!content.title.trim()}
            onChange={({ target }) =>
              setContent({ ...content, title: target.value })
            }
            className={cn(LIGHT_FIELD, 'h-14 text-2xl font-black md:text-2xl')}
          />
        </div>

        <details
          open={packId === null ? true : undefined}
          className={cn(LIGHT_CARD, 'p-4')}
        >
          <summary className="min-h-8 cursor-pointer text-lg font-extrabold">
            {packs.pasteTitle}
          </summary>
          <div className="max-w-3xl pt-3">
            <PackPaste
              content={content}
              json={pasteText}
              onJsonChange={setPasteText}
              onShowText={() => {
                setShownText(packText(content));
                setPasteText(packText(content));
              }}
              isDraft={isDraft}
              language={language}
              onLoad={(pasted) => {
                setContent(withKeptExtras([content, saved], pasted));
                packClips.detach();
                showRound(0);
              }}
            />
          </div>
        </details>

        <div className="flex flex-wrap gap-x-2 gap-y-3">
          {content.rounds.map(({ name }, index) => (
            <KeyButton
              key={index}
              tone={index === round ? 'main' : 'plain'}
              aria-pressed={index === round}
              onClick={() => showRound(index)}
              className={cn(SMALL_KEY, 'max-w-full')}
            >
              <span className="truncate">{name || packs.round(index + 1)}</span>
            </KeyButton>
          ))}
          {content.rounds.length < MAX_ROUNDS ? (
            <KeyButton
              tone="plain"
              onClick={() => {
                const { length } = content.rounds;
                setContent(
                  addRound(
                    content,
                    capitalized(packs.round(length + 1)),
                    capitalized(packs.theme(1))
                  )
                );
                showRound(length);
              }}
              className={SMALL_KEY}
            >
              {packs.addRound}
            </KeyButton>
          ) : null}
        </div>

        {current ? (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
            <section
              aria-label={current.name || packs.round(round + 1)}
              className="min-w-0 space-y-3"
            >
              <div className="flex gap-2">
                <Input
                  value={current.name}
                  maxLength={MAX_NAME}
                  aria-label={packs.roundName}
                  aria-invalid={!current.name.trim()}
                  onChange={({ target }) =>
                    setContent(
                      changeRound(content, round, { name: target.value })
                    )
                  }
                  className={cn(
                    LIGHT_FIELD,
                    'h-11 text-lg font-extrabold md:text-lg'
                  )}
                />
                <ConfirmButton
                  label={packs.removeRound}
                  detail={packs.removeQuestionsDetail}
                  cancel={text.cancel}
                  onConfirm={() => {
                    setContent(removeRound(content, round));
                    packClips.detach();
                    showRound(Math.max(0, round - 1));
                  }}
                  className={SMALL_KEY}
                />
              </div>
              <Label className="min-h-11 gap-3 text-base">
                <Checkbox
                  checked={current.noMinus ?? false}
                  onCheckedChange={(value) =>
                    setContent(
                      changeRound(content, round, {
                        noMinus: value === true || undefined,
                      })
                    )
                  }
                  className="size-6"
                />
                <span>
                  {text.noMinus.name}. {text.noMinus.rule}
                </span>
              </Label>
              <Label className="min-h-11 gap-3 text-base">
                <Input
                  value={current.surprises ?? ''}
                  inputMode="numeric"
                  autoComplete="off"
                  onChange={({ target }) =>
                    setContent(
                      changeRound(content, round, {
                        surprises: readCount(target.value),
                      })
                    )
                  }
                  className={cn(
                    LIGHT_FIELD,
                    'h-11 w-16 shrink-0 text-center text-base tabular-nums md:text-base'
                  )}
                />
                <span>{packs.surprises}</span>
              </Label>
              <PackRoundGrid
                content={content}
                round={round}
                problems={problems}
                clips={packClips.clips}
                selected={selected}
                onSelect={(position) =>
                  position ? select(position) : deselect()
                }
                onChange={setContent}
                text={text}
              />
            </section>
            <SelectedCell
              content={content}
              position={selected}
              packClips={packClips}
              isStored={packId !== null}
              language={language}
              problems={problems.filter((problem) =>
                isSamePosition(positionOf(problem), selected)
              )}
              onChange={setContent}
              onRemoved={deselect}
            />
          </div>
        ) : null}
        {content.supergame ? <p>{packs.supergameLater}</p> : null}

        <PackProblems
          problems={problems}
          language={language}
          onSelect={select}
        />
        <PackWarnings content={shownContent} language={language} />
        <Unchecked content={content} packs={packs} onSelect={select} />
        {packId ? (
          <PackClipList
            content={content}
            saved={saved}
            packClips={packClips}
            onSelect={select}
            language={language}
          />
        ) : null}
      </fieldset>

      <div className="sticky bottom-0 space-y-2 border-t-2 bg-background py-3">
        <UploadElsewhere
          packClips={packClips}
          selected={selected}
          language={language}
        />
        <KeyButton
          disabled={!maySave}
          onClick={() => void save()}
          className="w-full"
        >
          {isBusy ? packs.saving : packs.save}
        </KeyButton>
        <p role="status" className="pt-1 text-center font-semibold">
          {statusText(packs, { isDraft, isChanged, isStored: packId !== null })}
        </p>
        <p role="alert" className={ALERT}>
          {errorCode ? errorText(language, errorCode) : null}
        </p>
      </div>

      {packId ? (
        <>
          <NewGameButton
            language={language}
            packId={packId}
            blocked={blockedReason(packs, isDraft, isChanged, problems.length)}
          />
          <ConfirmButton
            variant="destructive"
            label={packs.remove}
            title={packs.removeTitle}
            detail={packs.removeDetail}
            cancel={text.cancel}
            // A file that arrives after its pack is gone would stay for good
            disabled={isBusy || isUploading}
            onConfirm={() => void remove(packId)}
            className="h-12 w-full text-base"
          />
          {isUploading ? (
            <p className="text-center">{packs.clips.waitForUpload}</p>
          ) : null}
        </>
      ) : null}
    </main>
  );
}

/** Of random surprises; nothing for none, and never more than a round can hold. */
const readCount = (typed: string): number | undefined =>
  Math.min(Number(typed.replace(/\D/g, '')), MAX_THEMES * MAX_CELLS) ||
  undefined;

type PackTexts = SvoyakText['packs'];

const emptyPack = (packs: PackTexts): PackContent =>
  newPack(
    packs.create,
    capitalized(packs.round(1)),
    capitalized(packs.theme(1))
  );

const statusText = (
  packs: PackTexts,
  {
    isDraft,
    isChanged,
    isStored,
  }: { isDraft: boolean; isChanged: boolean; isStored: boolean }
): string | null => {
  if (isDraft) return packs.pasteFirst;
  if (isChanged) return packs.unsaved;
  return isStored ? packs.saved : null;
};

const blockedReason = (
  packs: PackTexts,
  isDraft: boolean,
  isChanged: boolean,
  problemCount: number
): string | null => {
  if (isDraft) return packs.pasteFirst;
  if (isChanged) return packs.saveFirst;
  return problemCount > 0 ? packs.fixFirst : null;
};

/** The browser asks before a closed tab, a reload or Back drops the changes. */
const useLeaveWarning = (isChanged: boolean): void => {
  useEffect(() => {
    if (!isChanged) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isChanged]);
};

const FIELDS: ClipField[] = ['clip', 'answerClip'];

/** The upload and how it ended, unless the open cell shows it. */
function UploadElsewhere({
  packClips,
  selected,
  language,
}: {
  packClips: PackClipsApi;
  selected: CellPosition | null;
  language: Language;
}) {
  const { upload, notice } = packClips;
  const target = (upload ?? notice)?.target ?? null;
  const isShown =
    selected !== null &&
    FIELDS.some((field) => isSameTarget({ position: selected, field }, target));
  if (isShown) return null;
  return upload ? (
    <UploadProgress packClips={packClips} language={language} />
  ) : (
    <UploadResult packClips={packClips} language={language} />
  );
}

function SelectedCell({
  content,
  position,
  packClips,
  isStored,
  problems,
  language,
  onChange,
  onRemoved,
}: {
  content: PackContent;
  position: CellPosition | null;
  packClips: PackClipsApi;
  isStored: boolean;
  problems: React.ComponentProps<typeof PackCellForm>['problems'];
  language: Language;
  onChange: (content: PackContent) => void;
  onRemoved: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // On a phone the form is below the board
  useEffect(() => {
    if (position) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [position]);

  const { packs } = svoyakText[language];
  if (!position) return <p>{packs.pickCell}</p>;
  const theme = content.rounds[position.round].themes[position.theme];
  return (
    <div ref={ref} className="scroll-mb-32 lg:sticky lg:top-4">
      <PackCellForm
        key={`${position.round}.${position.theme}.${position.cell}`}
        cell={theme.cells[position.cell]}
        position={position}
        packClips={packClips}
        isStored={isStored}
        themeName={theme.name || packs.theme(position.theme + 1)}
        problems={problems}
        language={language}
        onChange={(change) => onChange(changeCell(content, position, change))}
        onRemove={() => {
          onRemoved();
          onChange(removeCell(content, position));
        }}
      />
    </div>
  );
}

function Unchecked({
  content,
  packs,
  onSelect,
}: {
  content: PackContent;
  packs: PackTexts;
  onSelect: (position: CellPosition) => void;
}) {
  const positions = uncheckedCells(content);
  if (positions.length === 0) return null;
  return (
    <details className={cn(LIGHT_CARD, 'p-4')}>
      <summary className="min-h-8 cursor-pointer text-lg font-extrabold">
        {packs.unchecked(positions.length)}
      </summary>
      <ul className="max-h-80 space-y-1 overflow-y-auto pt-3">
        {positions.map((position) => {
          const { round, theme, cell } = position;
          const { name, cells } = content.rounds[round].themes[theme];
          return (
            <li key={`${round}.${theme}.${cell}`}>
              <button
                type="button"
                onClick={() => onSelect(position)}
                className="min-h-11 w-full rounded-md px-2 text-left break-words outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <span className="font-semibold">
                  {name}, {cells[cell].price}:
                </span>{' '}
                {cells[cell].question}
              </button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
