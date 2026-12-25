import { describe, expect, it } from 'vitest';
import { SVOYAK_ERROR_CODES } from '@application/dtos/svoyak.dto';
import {
  MAX_CLIP_BYTES,
  MAX_CLIP_BYTES_PER_OWNER,
  MAX_CLIPS_PER_OWNER,
} from '@domain/svoyak/clip';
import { LAST_WINNER_DELAY_MS } from '@domain/svoyak/buzzer';
import {
  errorText,
  languageOf,
  problemText,
  svoyakText,
} from '@lib/svoyak-text';

/** The same in every language. */
const WITHOUT_CYRILLIC = ['languages.en', 'languages.ru'];
/** It names how the quiz's codes begin. */
const WITH_LATIN = ['errors.clipType', 'join.unknownCode', ...WITHOUT_CYRILLIC];

/** Every text of a dictionary with its key; functions get sample values. */
const textsOf = (value: unknown, key = ''): [string, string][] => {
  if (typeof value === 'string') return [[key, value]];
  if (typeof value === 'function') {
    const text = value as (...args: unknown[]) => string;
    // Numbers read well as names too; a Latin name would hide a missing text
    return [[key, text(7, 9)]];
  }
  return Object.entries(value as object).flatMap(([name, inner]) =>
    textsOf(inner, key ? `${key}.${name}` : name)
  );
};

describe('svoyakText', () => {
  it.each(['en', 'ru'] as const)('has no empty text in %s', (language) => {
    const texts = textsOf(svoyakText[language]);
    expect(texts.length).toBeGreaterThan(40);
    expect(texts.filter(([, text]) => !text.trim())).toEqual([]);
  });

  it('has Cyrillic in every Russian text, except the listed ones', () => {
    const without = textsOf(svoyakText.ru)
      .filter(([, text]) => !/[а-яё]/i.test(text))
      .map(([key]) => key);
    expect(without.sort()).toEqual(WITHOUT_CYRILLIC);
  });

  it('has no Latin letters in a Russian text, except the listed ones', () => {
    const mixed = textsOf(svoyakText.ru)
      .filter(([, text]) => /[a-z]/i.test(text))
      .map(([key]) => key);
    expect(mixed.sort()).toEqual(WITH_LATIN);
  });

  it('has no Cyrillic in an English text', () => {
    const mixed = textsOf(svoyakText.en).filter(([, text]) =>
      /[а-яё]/i.test(text)
    );
    expect(mixed).toEqual([]);
  });

  it('tells the delay of the last winner as it is', () => {
    const seconds = String(LAST_WINNER_DELAY_MS / 1000);
    expect(svoyakText.en.phone.slowed).toContain(`${seconds} s`);
    expect(svoyakText.en.remote.slowLastWinner).toContain(`${seconds} s`);
    const ru = `${seconds.replace('.', ',')} с`;
    expect(svoyakText.ru.phone.slowed).toContain(ru);
    expect(svoyakText.ru.remote.slowLastWinner).toContain(ru);
  });

  it('writes times as each language does', () => {
    expect(svoyakText.en.seconds(120)).toBe('0.12 s');
    expect(svoyakText.ru.seconds(120)).toBe('0,12 с');
    expect(svoyakText.en.seconds(4)).toBe('0.004 s');
  });
});

describe('clips', () => {
  const { clips } = svoyakText.en.packs;

  it('writes sizes in megabytes, never as nothing', () => {
    expect(clips.size(3.14 * 1024 * 1024)).toBe('3.1 MB');
    expect(clips.size(500)).toBe('0.1 MB');
    expect(svoyakText.ru.packs.clips.size(3.14 * 1024 * 1024)).toBe('3,1 МБ');
    expect(clips.space(0, MAX_CLIP_BYTES_PER_OWNER)).toContain('0.0 of 400 MB');
  });

  it('names a clip that cannot be played yet in words', () => {
    const place = {};
    const code = 'notSupportedYet' as const;
    expect(problemText('ru', { place, code, detail: 'answerClip' })).toBe(
      'Сыграть пока нельзя: звук, видео или картинка в ответе'
    );
    expect(problemText('en', { place, code, detail: 'cat' })).toContain('cat');
    expect(
      problemText('ru', { place, code: 'unknownField', detail: 'clip' })
    ).toContain('clip');
  });
});

describe('errorText', () => {
  const codes = [
    ...SVOYAK_ERROR_CODES,
    'badInput',
    'signedOut',
    'rateLimited',
    'noConnection',
    'uploadLost',
  ];

  it.each(['en', 'ru'] as const)(
    'has a text for every code in %s',
    (language) => {
      const general = errorText(language, 'unknown');
      expect(general).toBeTruthy();
      for (const code of codes) {
        expect(errorText(language, code), code).toBeTruthy();
        expect(errorText(language, code), code).not.toBe(general);
      }
    }
  );

  it.each(['nonsense', '', 'toString', '__proto__'])(
    'gives the general text for the unknown code "%s"',
    (code) => expect(errorText('en', code)).toBe(errorText('en', 'unknown'))
  );

  it.each(['en', 'ru'] as const)('names the real limits in %s', (language) => {
    const MB = 1024 * 1024;
    expect(errorText(language, 'clipTooBig')).toContain(
      String(MAX_CLIP_BYTES / MB)
    );
    const full = errorText(language, 'clipsFull');
    expect(full).toContain(String(MAX_CLIP_BYTES_PER_OWNER / MB));
    expect(full).toContain(String(MAX_CLIPS_PER_OWNER));
  });

  it('says what to do after a stale tap', () =>
    expect(errorText('en', 'stale')).toBe(
      'The game moved on, check and tap again'
    ));
});

describe('languageOf', () => {
  it.each([
    ['ru-RU,ru;q=0.9,en;q=0.8', 'ru'],
    ['ru', 'ru'],
    ['en;q=0.5, RU;q=0.9', 'ru'],
    ['en-GB,ru;q=0.5', 'en'],
    ['pt-PT', 'en'],
    ['rue', 'en'],
    ['', 'en'],
    [null, 'en'],
  ] as const)('%s is %s', (header, language) =>
    expect(languageOf(header)).toBe(language)
  );
});
