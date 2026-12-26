import { describe, expect, it } from 'vitest';
import {
  PACK_JSON_MAX_LENGTH,
  PACK_PROBLEM_CODES,
  packText,
  readPack,
  SavePackRequestSchema,
  PLAYABLE_TYPES,
} from '@application/dtos/svoyak-pack.dto';
import { SVOYAK_PROMPT } from '@lib/svoyak-prompt';
import { placeText, problemText, svoyakText } from '@lib/svoyak-text';

/** The sample of the design, with links and texts that are filled in. */
const makeSample = () => ({
  title: 'New Year 2027',
  rounds: [
    {
      name: 'Round 1',
      noMinus: true,
      surprises: 3,
      themes: [
        {
          name: 'Бобры',
          cells: [
            { price: 100, question: 'Q1', answer: 'A1' },
            {
              price: 300,
              type: 'cat',
              question: 'Q2',
              answer: 'A2',
              note: 'for the host only',
              answerLink: { url: 'https://youtu.be/x', from: 42, to: 55 },
            },
            { price: 500, type: 'bonus', question: 'A toast', points: 500 },
          ],
        },
      ],
    },
  ],
  supergame: { themes: [{ name: 'Озёра', question: 'Q3', answer: 'A3' }] },
});

type Json = Record<string, unknown>;

const readValue = (value: unknown) => readPack(JSON.stringify(value));
const cell = { price: 100, question: 'Q', answer: 'A' };
/** One round with one theme that holds these cells. */
const withCells = (...cells: Json[]) => ({
  title: 'Pack',
  rounds: [{ name: 'Round 1', themes: [{ name: 'Бобры', cells }] }],
});
/** "place: code field", the place as the host reads it. */
const linesOf = (value: unknown) =>
  readValue(value).problems.map(({ place, code, detail }) =>
    [`${placeText('en', place)}:`, code, detail].filter(Boolean).join(' ')
  );

describe('readPack', () => {
  it('reads the sample of the design, naming what cannot be played', () => {
    const { content, preview, problems } = readValue(makeSample());
    const sample = makeSample();
    const [first, second, third] = sample.rounds[0].themes[0].cells;
    expect(content?.rounds[0].themes[0].cells).toEqual([
      { ...first, type: 'normal' },
      second,
      { ...third, answer: '' },
    ]);
    expect(content?.supergame).toEqual(sample.supergame);
    expect(preview).toBe(content);
    expect(problems.map(({ code, detail }) => [code, detail])).toEqual([
      // The sample has only one normal cell for its three
      ['tooMany', 'surprises'],
    ]);
    expect(content?.rounds[0].noMinus).toBe(true);
  });

  it.each(['bonus', 'cat', 'double', 'flip', 'melt', 'swap', 'thief'])(
    'keeps a %s cell, ready to be played',
    (type) => {
      const value = withCells({ ...cell, type });
      expect(readValue(value).content?.rounds[0].themes[0].cells[0].type).toBe(
        type
      );
      expect(linesOf(value)).toEqual([]);
    }
  );

  it.each(['all'])('keeps a %s cell, which cannot be played yet', (type) => {
    const value = withCells({ ...cell, type });
    expect(readValue(value).content?.rounds[0].themes[0].cells[0].type).toBe(
      type
    );
    expect(linesOf(value)).toEqual([
      `Round 1, Бобры, 100: notSupportedYet ${type}`,
    ]);
  });

  it('reads back what it has read', () => {
    const { content } = readValue(makeSample());
    expect(readPack(JSON.stringify(content, null, 2)).content).toEqual(content);
  });

  it('keeps the tick of a checked question, and refuses another value', () => {
    const { content, problems } = readValue(
      withCells({ ...cell, checked: true })
    );
    expect(content?.rounds[0].themes[0].cells[0].checked).toBe(true);
    expect(problems).toEqual([]);
    expect(linesOf(withCells({ ...cell, checked: 'yes' }))).toEqual([
      'Round 1, Бобры, 100: wrongType checked',
    ]);
  });

  it.each([
    { id: 'c1' },
    { id: 'c1', from: 0.3 },
    { id: 'c1', to: 38 },
    { id: 'c1', from: 12.3, to: 12.4 },
    { id: 'c1', from: 86_399.9, to: 86_400 },
  ])('keeps the clip %o of a question and of an answer', (clip) => {
    const { content } = readValue(
      withCells({ ...cell, clip, answerClip: clip })
    );
    expect(content?.rounds[0].themes[0].cells[0]).toMatchObject({
      clip,
      answerClip: clip,
    });
  });

  it.each([
    {},
    'c1',
    { id: '' },
    { id: 'c\x00' },
    { id: 'c1', from: 1.25 },
    { id: 'c1', from: -1 },
    { id: 'c1', to: 86_401 },
    { id: 'c1', from: 5, to: 5 },
    { id: 'c1', to: 0 },
    { id: 'c1', url: 'https://example.com/x.mp3' },
  ])('refuses the clip %o', (clip) => {
    expect(readValue(withCells({ ...cell, clip })).content).toBeNull();
  });

  it('names the line of a typo', () => {
    expect(readPack('{\n"title": "Pack",\n}')).toEqual({
      content: null,
      preview: null,
      problems: [{ place: {}, code: 'notJson', detail: '3' }],
    });
  });

  it.each(['```json\n', '```\n', '\n```JSON\r\n'])(
    'accepts a code block that starts with %j',
    (fence) => {
      const json = JSON.stringify(withCells(cell), null, 2);
      const read = readPack([fence, json, '\n```\n'].join(''));
      expect(read.problems).toEqual([]);
      expect(read.content?.title).toBe('Pack');
    }
  );

  it('counts the lines of a code block as pasted', () => {
    const { problems } = readPack('```json\n{\n"title": "Pack",\n}\n```');
    expect(problems[0]).toMatchObject({ code: 'notJson', detail: '4' });
  });

  it('names an unknown field and what is missing because of it', () => {
    const { price, ...rest } = cell;
    const value = withCells(cell, { ...rest, pirce: price });
    expect(readValue(value).content).toBeNull();
    expect(linesOf(value)).toEqual([
      'Round 1, Бобры, cell 2: unknownField pirce',
      'Round 1, Бобры, cell 2: badPrice',
    ]);
  });

  it('stores a missing text as empty and names it', () => {
    const value = withCells({ price: 100 }, { ...cell, answer: '  ' });
    const cells = readValue(value).content?.rounds[0].themes[0].cells;
    expect(cells?.map(({ question, answer }) => [question, answer])).toEqual([
      ['', ''],
      ['Q', ''],
    ]);
    expect(linesOf(value)).toEqual([
      'Round 1, Бобры, 100: questionMissing',
      'Round 1, Бобры, 100: answerMissing',
      'Round 1, Бобры, 100: answerMissing',
    ]);
  });

  it('shows the board and every mistake although one stops the import', () => {
    const value = withCells({ ...cell, extra: 1 }, { price: 200, answer: 'A' });
    const { content, preview } = readValue(value);
    expect(content).toBeNull();
    expect(preview?.rounds[0].themes[0].cells).toMatchObject([
      { price: 100, question: 'Q' },
      { price: 200, question: '' },
    ]);
    expect(linesOf(value)).toEqual([
      'Round 1, Бобры, 100: unknownField extra',
      'Round 1, Бобры, 200: questionMissing',
    ]);
  });

  it.each<[string, Json, string]>([
    ['a price as text', { price: '100' }, 'cell 1: badPrice'],
    ['a price of 0', { price: 0 }, 'cell 1: badPrice'],
    ['a price above 100000', { price: 100_001 }, 'cell 1: badPrice'],
    ['a number as question', { question: 5 }, '100: wrongType question'],
    ['null as answer', { answer: null }, '100: wrongType answer'],
    ['an unknown type', { type: 'dog' }, '100: badValue type'],
    ['too many points', { points: 100_001 }, '100: badValue points'],
    [
      'a long question',
      { question: 'x'.repeat(1001) },
      '100: tooLong question',
    ],
    ['a long answer', { answer: 'x'.repeat(201) }, '100: tooLong answer'],
    ['a long note', { note: 'x'.repeat(1001) }, '100: tooLong note'],
    ['a NUL', { question: 'a\x00b' }, '100: badValue question'],
    ['half an emoji', { answer: '🦫'.slice(0, 1) }, '100: badValue answer'],
  ])('refuses %s', (_, over, line) => {
    const value = withCells({ ...cell, ...over });
    expect(readValue(value).content).toBeNull();
    expect(linesOf(value)).toEqual([`Round 1, Бобры, ${line}`]);
  });

  it('keeps line breaks in a question', () => {
    const value = withCells({ ...cell, question: 'One\nTwo' });
    expect(readValue(value).problems).toEqual([]);
  });

  it.each([
    [{ url: 'http://example.com' }, 'url'],
    [{ url: 'javascript:alert(1)' }, 'url'],
    [{ url: 'example.com' }, 'url'],
    [{ url: 'https://example.com/\x00' }, 'url'],
    [{ url: 'https://example.com', from: -1 }, 'from'],
    [{ url: 'https://example.com', to: 86_401 }, 'to'],
    [{ url: 'https://example.com', from: 10, to: 10 }, 'to'],
    [{ url: 'https://example.com', to: 0 }, 'to'],
  ])('refuses the answer link %j', (answerLink, field) => {
    expect(linesOf(withCells({ ...cell, answerLink }))).toEqual([
      `Round 1, Бобры, 100: badValue ${field}`,
    ]);
  });

  it('refuses 9 cells, 9 themes, 21 rounds and 11 supergame themes', () => {
    const theme = { name: 'Бобры', cells: [cell] };
    const round = { name: 'Round 1', themes: [theme] };
    expect(linesOf(withCells(...Array<Json>(9).fill(cell)))).toEqual([
      'Round 1, Бобры: tooMany cells',
    ]);
    const wide = { ...round, themes: Array(9).fill(theme) };
    expect(linesOf({ title: 'Pack', rounds: [wide] })).toEqual([
      'Round 1: tooMany themes',
    ]);
    expect(linesOf({ title: 'Pack', rounds: Array(21).fill(round) })).toEqual([
      'Pack: tooMany rounds',
    ]);
    const supergame = { themes: Array(11).fill({ name: 'Озёра' }) };
    expect(linesOf({ ...withCells(cell), supergame })).toEqual([
      'Supergame: tooMany themes',
    ]);
  });

  it('names a place without a name by its number', () => {
    const value = { title: 'Pack', rounds: [{ themes: [{ cells: [cell] }] }] };
    expect(linesOf(value).sort()).toEqual([
      'round 1, theme 1: badValue name',
      'round 1: badValue name',
    ]);
  });

  it.each([
    ['5', ['Pack: wrongType']],
    ['[]', ['Pack: wrongType']],
    ['null', ['Pack: wrongType']],
    ['{}', ['Pack: badValue title', 'Pack: none rounds']],
    ['{"title":"P","rounds":{}}', ['Pack: wrongType rounds']],
    [
      '{"title":"P","rounds":[7]}',
      ['round 1: wrongType', 'round 1: none themes'],
    ],
  ])('says what is wrong with %s', (json, lines) => {
    expect(linesOf(JSON.parse(json))).toEqual(lines);
  });

  it('stays small for a hostile file', () => {
    const keys = Object.fromEntries(
      Array.from({ length: 20_000 }, (_, i) => [`k${i}`, 0])
    );
    expect(readValue({ ...withCells(cell), ...keys }).problems).toHaveLength(
      200
    );
    const numbers = { title: 'Pack', rounds: Array(100_000).fill(7) };
    expect(readValue(numbers).problems.length).toBeLessThan(50);
    const long = readPack(' '.repeat(PACK_JSON_MAX_LENGTH + 1));
    expect(long.problems).toEqual([
      { place: {}, code: 'tooLong', limit: PACK_JSON_MAX_LENGTH },
    ]);
  });
});

describe('SVOYAK_PROMPT', () => {
  it('shows a sample that can be played', () => {
    const sample = SVOYAK_PROMPT.slice(
      SVOYAK_PROMPT.indexOf('\n{'),
      SVOYAK_PROMPT.indexOf('\n}') + 2
    );
    const { content, problems } = readPack(sample);
    expect(problems).toEqual([]);
    expect(content?.rounds).toHaveLength(1);
  });

  it('asks for the special cells that can be played, and no others', () => {
    const asked = [...SVOYAK_PROMPT.matchAll(/^ {2}- "(\w+)":/gm)];
    expect(asked.map(([, type]) => type).sort()).toEqual([...PLAYABLE_TYPES]);
  });
});

describe('the texts of problems', () => {
  it.each(['en', 'ru'] as const)('has one for every code in %s', (language) => {
    const { problems } = svoyakText[language].packs;
    expect(Object.keys(problems).sort()).toEqual(
      [...PACK_PROBLEM_CODES].sort()
    );
    const [problem] = readValue(withCells({ ...cell, pirce: 1 })).problems;
    expect(problemText(language, problem)).toContain('pirce');
  });

  it('names the field of the editor for too many surprises', () => {
    const problem = { place: {}, code: 'tooMany' as const, limit: 3 };
    expect(problemText('ru', { ...problem, detail: 'surprises' })).toBe(
      'Слишком много: Случайные сюрпризы (surprises), можно 3'
    );
  });

  it('never shows "undefined"', () => {
    for (const code of ['tooLong', 'wrongType', 'badValue'] as const) {
      const problem = { place: {}, code, limit: 5 };
      expect(problemText('en', problem)).not.toContain('undefined');
      expect(problemText('ru', problem)).not.toContain('undefined');
    }
  });

  it('names places in the language of the screen', () => {
    const place = { round: { index: 0, label: 'Бобры' }, cell: { index: 1 } };
    expect(placeText('en', place)).toBe('Бобры, cell 2');
    expect(placeText('ru', place)).toBe('Бобры, вопрос 2');
    expect(placeText('ru', {})).toBe('Набор');
  });
});

describe('packText', () => {
  it('is indented, and reads back as the same pack', () => {
    const { content } = readPack(JSON.stringify(makeSample()));
    if (!content) throw new Error('no content');
    expect(packText(content)).toContain('\n  "title"');
    expect(readPack(packText(content)).content).toEqual(content);
  });

  it('leaves the ticks and clips out', () => {
    const { content } = readValue(
      withCells({
        ...cell,
        checked: true,
        clip: { id: 'c1' },
        answerClip: { id: 'c2' },
      })
    );
    if (!content) throw new Error('no content');
    expect(packText(content)).not.toMatch(/checked|clip/i);
  });

  it('drops the line breaks when they would make it too long to save', () => {
    const question = 'x'.repeat(300);
    const cells = Array.from({ length: 8 }, (_, at) => ({
      price: at + 1,
      question,
      answer: 'A',
    }));
    const themes = Array.from({ length: 8 }, () => ({ name: 'T', cells }));
    const rounds = Array.from({ length: 20 }, () => ({ name: 'R', themes }));
    const { content } = readPack(JSON.stringify({ title: 'Big', rounds }));
    if (!content) throw new Error('no content');
    expect(JSON.stringify(content, null, 2).length).toBeGreaterThan(
      PACK_JSON_MAX_LENGTH
    );
    expect(readPack(packText(content)).content).toEqual(content);
  });
});

describe('SavePackRequestSchema', () => {
  it('refuses more text than a pack may have', () => {
    const isAccepted = (length: number) =>
      SavePackRequestSchema.safeParse({ json: 'x'.repeat(length) }).success;
    expect(isAccepted(PACK_JSON_MAX_LENGTH)).toBe(true);
    expect(isAccepted(PACK_JSON_MAX_LENGTH + 1)).toBe(false);
  });
});
