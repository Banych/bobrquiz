'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import type { Language } from '@application/dtos/svoyak.dto';
import {
  readPack,
  type PackContent,
  type PackProblem,
} from '@application/dtos/svoyak-pack.dto';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { hasProblem, isBlank } from '@lib/svoyak-pack-edit';
import { SVOYAK_PROMPT } from '@lib/svoyak-prompt';
import { svoyakText, type SvoyakText } from '@lib/svoyak-text';
import { ConfirmButton } from './confirm-button';
import { KeyButton, LIGHT_FIELD } from './key-button';
import { PackProblems } from './pack-problems';
import { PackWarnings } from './pack-warnings';

type PackPasteProps = {
  /** What is in the editor now. */
  content: PackContent;
  /** The text in the box. The editor holds it, to protect it from being lost. */
  json: string;
  onJsonChange: (json: string) => void;
  /** Puts the pack of the editor into the box. */
  onShowText: () => void;
  /** It holds something that is not in the editor. */
  isDraft: boolean;
  onLoad: (pasted: PackContent) => void;
  language: Language;
};

/** A whole pack as text: into the editor, or out of it to change it elsewhere. */
export function PackPaste({
  content,
  json,
  onJsonChange,
  onShowText,
  isDraft,
  onLoad,
  language,
}: PackPasteProps) {
  const text = svoyakText[language];
  const { packs } = text;
  const [isLoaded, setIsLoaded] = useState(false);
  // A long text must not slow the typing down
  const shownJson = useDeferredValue(json);
  const read = useMemo(
    () => (shownJson.trim() ? readPack(shownJson) : null),
    [shownJson]
  );
  const pasted = shownJson === json ? (read?.content ?? null) : null;

  const change = (value: string) => {
    onJsonChange(value);
    setIsLoaded(false);
  };
  const load = () => {
    if (!pasted) return;
    onLoad(pasted);
    onJsonChange('');
    setIsLoaded(true);
  };

  const loadClass = 'h-12 w-full text-base';
  return (
    <div className="space-y-3">
      <p>{packs.howTo}</p>
      <CopyPrompt packs={packs} />
      <Label htmlFor="pack-json">{packs.paste}</Label>
      <Textarea
        id="pack-json"
        value={json}
        onChange={(event) => change(event.target.value)}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        className={cn(
          LIGHT_FIELD,
          'field-sizing-fixed h-48 font-mono text-base font-normal'
        )}
      />
      {isBlank(content) ? (
        <KeyButton disabled={!pasted} onClick={load} className={loadClass}>
          {packs.load}
        </KeyButton>
      ) : (
        <ConfirmButton
          variant="default"
          label={packs.load}
          title={packs.replaceTitle}
          detail={packs.replaceDetail}
          confirm={packs.replace}
          cancel={text.cancel}
          disabled={!pasted}
          onConfirm={load}
          className={loadClass}
        />
      )}
      {isDraft ? (
        <ConfirmButton
          label={packs.clearText}
          detail={packs.clearTextDetail}
          cancel={text.cancel}
          onConfirm={() => change('')}
          className={loadClass}
        />
      ) : (
        <KeyButton
          tone="plain"
          onClick={() => {
            onShowText();
            setIsLoaded(false);
          }}
          className={loadClass}
        >
          {packs.showText}
        </KeyButton>
      )}
      <p role="status" className="text-center empty:hidden">
        {isLoaded ? packs.loaded : null}
      </p>
      {read ? (
        <>
          <PackProblems problems={read.problems} language={language} />
          {read.preview ? (
            <>
              <PackWarnings content={read.preview} language={language} />
              <Preview
                content={read.preview}
                problems={read.problems}
                packs={packs}
              />
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function CopyPrompt({ packs }: { packs: SvoyakText['packs'] }) {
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
      <KeyButton
        tone="plain"
        onClick={() => void copy()}
        className="h-12 w-full text-base"
      >
        {packs.copyPrompt}
      </KeyButton>
      <p role="status" className="text-center empty:hidden">
        {result ? packs[result] : null}
      </p>
      {result === 'copyFailed' ? (
        <Textarea
          readOnly
          aria-label={packs.copyPrompt}
          value={SVOYAK_PROMPT}
          onFocus={(event) => event.target.select()}
          className={cn(LIGHT_FIELD, 'field-sizing-fixed h-40 font-normal')}
        />
      ) : null}
    </div>
  );
}

/** The boards of the text, with the cells that need work in red. */
function Preview({
  content,
  problems,
  packs,
}: {
  content: PackContent;
  problems: PackProblem[];
  packs: SvoyakText['packs'];
}) {
  return (
    <section className="space-y-4">
      <h3 className="text-lg font-extrabold">{packs.preview}</h3>
      {content.rounds.map(({ name, themes }, round) => (
        <div key={round} className="space-y-2">
          <h4 className="font-bold break-words">
            {name || packs.round(round + 1)}
          </h4>
          {themes.map((theme, themeIndex) => (
            <div
              key={themeIndex}
              className="grid grid-cols-[8rem_1fr] items-baseline gap-3"
            >
              <p className="break-words">
                {theme.name || packs.theme(themeIndex + 1)}
              </p>
              <ul className="flex flex-wrap gap-1">
                {theme.cells.map(({ price }, cell) => {
                  const position = { round, theme: themeIndex, cell };
                  const isBad = hasProblem(problems, position);
                  return (
                    <li
                      key={cell}
                      className={cn(
                        'rounded-md border px-2 py-1 tabular-nums',
                        isBad && 'border-destructive font-bold text-destructive'
                      )}
                    >
                      {price || '?'}
                      {isBad ? (
                        <span className="sr-only"> {packs.hasProblem}</span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
