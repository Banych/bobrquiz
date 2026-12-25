'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Language } from '@application/dtos/svoyak.dto';
import {
  LONG_QUESTION,
  readPack,
  type PackContent,
  type PackProblem,
} from '@application/dtos/svoyak-pack.dto';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { usePageTitle, useSvoyakLanguage } from '@hooks/use-svoyak-language';
import { cn } from '@/lib/utils';
import { packPath, postSvoyak, requestCode, sendSvoyak } from '@lib/svoyak-api';
import { SVOYAK_PROMPT } from '@lib/svoyak-prompt';
import {
  errorText,
  placeText,
  problemText,
  svoyakText,
  type SvoyakText,
} from '@lib/svoyak-text';
import { ConfirmButton } from './confirm-button';
import { LanguageSwitch } from './language-switch';
import { NewGameButton } from './new-game-button';

type PackImportProps = {
  /** Null for a pack that is not saved yet. */
  packId: string | null;
  /** The stored pack in the import format; empty for a new one. */
  savedJson: string;
  initialLanguage: Language;
};

/** A pack of questions as text: paste, see the board and the mistakes, save. */
export function PackImport({
  packId,
  savedJson,
  initialLanguage,
}: PackImportProps) {
  const router = useRouter();
  const { language, setLanguage } = useSvoyakLanguage(initialLanguage);
  const text = svoyakText[language];
  usePageTitle(`${text.packs.pageTitle} — ${text.gameName}`);

  const [json, setJson] = useState(savedJson);
  const [saved, setSaved] = useState(savedJson);
  const [isBusy, setIsBusy] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  // A long text must not slow the typing down
  const shownJson = useDeferredValue(json);
  const read = useMemo(
    () => (shownJson.trim() ? readPack(shownJson) : null),
    [shownJson]
  );
  const isChanged = json !== saved;
  const isSaved = packId !== null && !isChanged;
  const maySave =
    !isBusy && isChanged && shownJson === json && read?.content != null;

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
      if (packId) {
        await sendSvoyak('PUT', packPath(packId), { json });
        setSaved(json);
        // The list of packs shows the title and the mistakes
        router.refresh();
        return 'staying';
      }
      const created = await postSvoyak<{ packId: string }>(
        '/api/svoyak/packs',
        { json }
      );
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

  const saveClass = 'h-14 w-full text-lg';
  return (
    <main
      lang={language}
      className="mx-auto min-h-dvh max-w-3xl space-y-6 px-4 py-6"
    >
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <Link
            href="/host/svoyak"
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {text.packs.back}
          </Link>
          <h1 className="text-2xl font-bold break-words">
            {read?.preview?.title || text.packs.create}
          </h1>
        </div>
        <LanguageSwitch
          value={language}
          onChange={setLanguage}
          label={text.deviceLanguage}
        />
      </header>

      <section className="space-y-3">
        <p>{text.packs.howTo}</p>
        <CopyPrompt text={text} />
        <Label htmlFor="pack-json">{text.packs.paste}</Label>
        <Textarea
          id="pack-json"
          value={json}
          onChange={(event) => setJson(event.target.value)}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          className="field-sizing-fixed h-64 font-mono text-base"
        />
        {packId ? (
          <ConfirmButton
            variant="default"
            label={text.packs.save}
            title={text.packs.replaceTitle}
            detail={text.packs.replaceDetail}
            confirm={text.packs.replace}
            cancel={text.cancel}
            disabled={!maySave}
            onConfirm={() => void save()}
            className={saveClass}
          />
        ) : (
          <Button
            disabled={!maySave}
            onClick={() => void save()}
            className={saveClass}
          >
            {isBusy ? text.packs.saving : text.packs.save}
          </Button>
        )}
        <p role="status" className="text-center empty:hidden">
          {isSaved ? text.packs.saved : null}
        </p>
        <p role="alert" className="text-center text-destructive empty:hidden">
          {errorCode ? errorText(language, errorCode) : null}
        </p>
      </section>

      {read ? (
        <>
          <Problems problems={read.problems} language={language} />
          {read.preview ? (
            <Preview
              content={read.preview}
              problems={read.problems}
              text={text}
            />
          ) : null}
        </>
      ) : null}

      {packId ? (
        <>
          <NewGameButton
            language={language}
            packId={packId}
            blocked={blockedReason(text, isSaved, read?.problems.length ?? 0)}
          />
          <ConfirmButton
            variant="destructive"
            label={text.packs.remove}
            title={text.packs.removeTitle}
            detail={text.packs.removeDetail}
            cancel={text.cancel}
            disabled={isBusy}
            onConfirm={() => void remove(packId)}
            className="h-12 w-full text-base"
          />
        </>
      ) : null}
    </main>
  );
}

const blockedReason = (
  { packs }: SvoyakText,
  isSaved: boolean,
  problemCount: number
): string | null => {
  if (!isSaved) return packs.saveFirst;
  return problemCount > 0 ? packs.fixFirst : null;
};

function CopyPrompt({ text: { packs } }: { text: SvoyakText }) {
  const [result, setResult] = useState<'copied' | 'copyFailed' | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(SVOYAK_PROMPT);
      setResult('copied');
    } catch {
      setResult('copyFailed');
    }
  };
  return (
    <div className="space-y-2">
      <Button
        variant="secondary"
        onClick={() => void copy()}
        className="h-12 w-full text-base"
      >
        {packs.copyPrompt}
      </Button>
      <p role="status" className="text-center empty:hidden">
        {result ? packs[result] : null}
      </p>
      {result === 'copyFailed' ? (
        <Textarea
          readOnly
          aria-label={packs.copyPrompt}
          value={SVOYAK_PROMPT}
          onFocus={(event) => event.target.select()}
          className="field-sizing-fixed h-40"
        />
      ) : null}
    </div>
  );
}

function Problems({
  problems,
  language,
}: {
  problems: PackProblem[];
  language: Language;
}) {
  const { packs } = svoyakText[language];
  if (problems.length === 0)
    return (
      <p role="status" className="font-semibold">
        {packs.noProblems}. {packs.checkFacts}
      </p>
    );
  return (
    <section className="space-y-2 rounded-xl border border-destructive p-4">
      <h2 className="text-xl font-semibold text-destructive">{packs.toFix}</h2>
      <ul className="max-h-80 list-inside list-disc space-y-1 overflow-y-auto">
        {problems.map((problem, index) => (
          <li key={index} className="break-words">
            <span className="font-semibold">
              {placeText(language, problem.place)}
            </span>
            : {problemText(language, problem)}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Preview({
  content,
  problems,
  text: { packs },
}: {
  content: PackContent;
  problems: PackProblem[];
  text: SvoyakText;
}) {
  const isBad = (round: number, theme: number, cell: number): boolean =>
    problems.some(
      ({ place }) =>
        !place.supergame &&
        place.round?.index === round &&
        place.theme?.index === theme &&
        place.cell?.index === cell
    );
  return (
    <section className="space-y-6">
      <h2 className="text-xl font-semibold">{packs.preview}</h2>
      {content.supergame ? <p>{packs.supergameLater}</p> : null}
      {content.rounds.map((round, roundIndex) => (
        <div key={roundIndex} className="space-y-4">
          <h3 className="text-lg font-bold break-words">
            {round.name || packs.round(roundIndex + 1)}
          </h3>
          {round.themes.map((theme, themeIndex) => (
            <div key={themeIndex} className="space-y-2">
              <h4 className="font-medium break-words">
                {theme.name || packs.theme(themeIndex + 1)}
              </h4>
              <ul className="space-y-2">
                {theme.cells.map((cell, cellIndex) => (
                  <CellPreview
                    key={cellIndex}
                    cell={cell}
                    isBad={isBad(roundIndex, themeIndex, cellIndex)}
                    packs={packs}
                  />
                ))}
              </ul>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

function CellPreview({
  cell: { price, question, answer, note },
  isBad,
  packs,
}: {
  cell: PackContent['rounds'][number]['themes'][number]['cells'][number];
  isBad: boolean;
  packs: SvoyakText['packs'];
}) {
  return (
    <li
      className={cn(
        'grid grid-cols-[4.5rem_1fr] gap-3 rounded-md border p-3',
        isBad && 'border-destructive bg-destructive/10'
      )}
    >
      <p className="font-bold tabular-nums">
        {price || '?'}
        {isBad ? (
          <span className="block text-xs font-semibold text-destructive">
            {packs.hasProblem}
          </span>
        ) : null}
      </p>
      <div className="min-w-0 space-y-1 break-words">
        <p className="whitespace-pre-line">{question}</p>
        <p>
          <span className="font-semibold">{packs.answer}: </span>
          {answer}
        </p>
        {note ? (
          <p className="text-sm">
            {packs.note}: {note}
          </p>
        ) : null}
        {question.length > LONG_QUESTION ? (
          <p className="text-sm font-semibold">
            {packs.longQuestion(question.length)}
          </p>
        ) : null}
      </div>
    </li>
  );
}
