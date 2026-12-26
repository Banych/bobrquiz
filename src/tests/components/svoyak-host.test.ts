import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicView, RemoteView } from '@application/dtos/svoyak.dto';
import { readPack, type PackContent } from '@application/dtos/svoyak-pack.dto';
import { GamesScreen } from '@components/svoyak/games-screen';
import { ALERT, KeyButton } from '@components/svoyak/key-button';
import { PackEditor } from '@components/svoyak/pack-editor';
import { PackProblems } from '@components/svoyak/pack-problems';
import { PackTypeBox } from '@components/svoyak/pack-type-box';
import { RemoteScreen } from '@components/svoyak/remote-screen';
import { svoyakText } from '@lib/svoyak-text';
import { makeQuestionView, makeView } from '../lib/svoyak-fixtures';

const LENA = '#ffab9f';

const host = vi.hoisted(() => ({
  view: undefined as unknown,
  errorCode: null as string | null,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@hooks/use-svoyak-host', () => ({
  useSvoyakRemote: () => ({ data: host.view, error: null }),
  useSvoyakActions: () => ({
    act: vi.fn(),
    undo: vi.fn(),
    changeSeat: vi.fn(),
    busy: false,
    errorCode: host.errorCode,
  }),
}));

const remote = (
  view: PublicView,
  over: Partial<RemoteView> = {},
  language: 'en' | 'ru' = 'en'
): string => {
  host.view = {
    public: view,
    questionText: 'Что строят бобры?',
    answer: 'Плотины',
    note: null,
    presses: [],
    canUndo: true,
    moving: [],
    slowLastWinner: false,
    clip: null,
    hasAnswerLink: false,
    giftPoints: null,
    receivers: [],
    targets: [],
    wroteCount: 0,
    answers: [],
    ...over,
  } satisfies RemoteView;
  return renderToStaticMarkup(
    createElement(RemoteScreen, { gameId: 'g1', initialLanguage: language })
  );
};
const rootOf = (html: string): string => /^<main[^>]*>/.exec(html)?.[0] ?? '';
/** The opening tag of the button with this text. */
const keyOf = (html: string, label: string): string =>
  new RegExp(`<button[^>]*>(?=${label}</button>)`).exec(html)?.[0] ?? '';

beforeEach(() => {
  host.view = undefined;
  host.errorCode = null;
});

describe('the remote', () => {
  it('is dark pine, also before the game has loaded', () => {
    const loading = renderToStaticMarkup(
      createElement(RemoteScreen, { gameId: 'g1', initialLanguage: 'en' })
    );
    for (const html of [loading, remote(makeView())]) {
      expect(rootOf(html)).toContain('data-theme="pine"');
      expect(rootOf(html)).not.toMatch(/\bdark\b/);
    }
  });

  it('shows each player beside their colour', () => {
    for (const phase of ['lobby', 'board'] as const) {
      const html = remote(makeView({ phase }));
      expect(html).toContain('Лена');
      expect(html).toContain(`--pc:${LENA}`);
    }
  });

  it('keeps a played key pushed in, without its price', () => {
    const html = remote(makeView());
    const played = /<button[^>]*, played"[^>]*>/.exec(html)?.[0] ?? '';
    expect(played).toContain('bg-pine-down');
    expect(played).toContain('disabled=""');
    expect(html).toContain(`${played}</button>`);
  });

  it('opens the buzzer with a key in the colour of the one who chose', () => {
    const html = remote(makeQuestionView({}, { chooser: 'lena' }));
    expect(keyOf(html, 'Open buzzer')).toContain(`--pc:${LENA}`);
    expect(keyOf(html, 'Nobody knows')).not.toContain('--pc:');
  });

  it('judges with a green and a red key, under the name in its colour', () => {
    const winner = { seatId: 'lena', reactionMs: 310 };
    const html = remote(
      makeQuestionView({ openingId: 'o1', winner }),
      { presses: [{ ...winner, late: false }] },
      'ru'
    );
    expect(keyOf(html, 'Верно')).toContain('bg-pine-good');
    expect(keyOf(html, 'Неверно')).toContain('bg-destructive');
    expect(html).toMatch(
      new RegExp(`<p style="--pc:${LENA}"[^>]*>Отвечает Лена</p>`)
    );
    expect(html).toContain('Плотины');
  });

  it('says how many questions of this round hide a surprise', () => {
    expect(remote(makeView({ surprises: 3 }))).toContain(
      'Questions with a surprise: 3'
    );
    for (const view of [makeView(), makeQuestionView({}, { surprises: 3 })])
      expect(remote(view)).not.toContain('Questions with a surprise');
  });

  it('says that wrong answers cost nothing in this round', () => {
    const rule = 'A wrong answer costs nothing';
    expect(remote(makeView({ noMinus: true }))).toContain(rule);
    expect(remote(makeView())).not.toContain(rule);
  });

  describe('with a special cell', () => {
    it('shows the question after its surprise', () => {
      const html = remote(makeQuestionView({ special: 'double', intro: true }));
      expect(html).toContain('Right and wrong both count double');
      expect(html).toContain('Что строят бобры?');
      expect(keyOf(html, 'Show question')).not.toBe('');
      expect(keyOf(html, 'Open buzzer')).toBe('');
      expect(keyOf(html, 'Nobody knows')).toBe('');
    });

    it('offers the question from the bag to the others, with its price', () => {
      const bag = makeQuestionView({ special: 'cat', intro: true });
      const html = remote(bag, { receivers: ['lena'] });
      expect(html).toContain('Who gets the question?');
      expect(html).toMatch(
        new RegExp(`<button[^>]*--pc:${LENA}[^>]*><span[^>]*>Лена<`)
      );
      expect(html).not.toMatch(/<button[^>]*><span[^>]*>Миша</);
      expect(html).toMatch(/<output[^>]*>200<\/output>/);
      expect(html).toContain('aria-label="Raise the price"');
      expect(keyOf(html, 'Show question')).toBe('');
    });

    it('offers no price before the names, so that nothing moves', () => {
      const html = remote(makeQuestionView({ special: 'cat', intro: true }));
      expect(html).not.toContain('Who gets the question?');
      expect(html).not.toContain('aria-label="Raise the price"');
    });

    it.each([
      [250, false],
      [100, true],
      [50, false],
      [10, true],
    ])('lets a price of %i go down: %s', (price, isLowest) => {
      const bag = makeQuestionView({ special: 'cat', intro: true, price });
      const html = remote(bag, { receivers: ['lena'] });
      const key = /<button[^>]*aria-label="Lower the price"[^>]*>/.exec(html);
      expect(key?.[0].includes('disabled=""')).toBe(isLowest);
    });

    it('judges the one who got it, without a press', () => {
      const html = remote(
        makeQuestionView({ special: 'cat', answerer: 'lena' })
      );
      expect(html).toContain('Лена answers');
      expect(keyOf(html, 'Correct')).not.toBe('');
      expect(keyOf(html, 'Wrong')).not.toBe('');
      expect(keyOf(html, 'Open buzzer')).toBe('');
      expect(keyOf(html, 'Nobody knows')).toBe('');
    });

    it('shows the price as it falls', () => {
      const leak = { full: 500, ms: 0, openMs: 11_000 };
      const html = remote(
        makeQuestionView({ special: 'melt', price: 500, openingId: 'o1', leak })
      );
      expect(html).toContain('Бобры · 300');
    });

    it('gives a gift or not, with no buzzer', () => {
      const html = remote(
        makeQuestionView({ special: 'bonus' }, { chooser: 'lena' }),
        { giftPoints: -300, answer: '' }
      );
      expect(html).toContain('Лена −300');
      expect(keyOf(html, 'Give points')).toContain('bg-pine-good');
      expect(keyOf(html, 'No points')).not.toBe('');
      expect(html).not.toContain('Right answer');
      expect(keyOf(html, 'Open buzzer')).toBe('');
    });

    it('cannot give a gift to nobody', () => {
      const view = makeQuestionView({ special: 'bonus' }, { chooser: null });
      const html = remote(view, { giftPoints: 500 });
      expect(keyOf(html, 'Give points')).toContain('disabled=""');
      expect(html).not.toContain('+500');
    });
  });

  describe('with a clip', () => {
    const clipOf = (over: Partial<NonNullable<RemoteView['clip']>> = {}) => ({
      startId: 's1',
      playing: true,
      file: { kind: 'sound' as const, url: 'https://files/a' },
      ...over,
    });
    const asked = makeQuestionView({ openingId: 'o1' });

    it('has a key to pause or play it, and one for the start', () => {
      const playing = remote(asked, { clip: clipOf() });
      expect(keyOf(playing, 'Pause')).not.toBe('');
      expect(keyOf(playing, 'From the start')).not.toBe('');
      const paused = remote(asked, { clip: clipOf({ playing: false }) }, 'ru');
      expect(keyOf(paused, 'Играть')).not.toBe('');
      expect(keyOf(paused, 'Пауза')).toBe('');
    });

    it('has them for the clip of the answer too', () => {
      const html = remote(makeQuestionView({ revealed: true }), {
        clip: clipOf(),
      });
      expect(keyOf(html, 'Pause')).not.toBe('');
    });

    it('has none for a picture, or while somebody answers', () => {
      const image = { kind: 'image' as const, url: 'https://files/a' };
      const winner = { seatId: 'lena', reactionMs: 310 };
      for (const html of [
        remote(asked, { clip: clipOf({ file: image }) }),
        remote(makeQuestionView({ openingId: 'o1', winner }), {
          clip: clipOf(),
        }),
        remote(asked),
      ])
        expect(keyOf(html, 'From the start')).toBe('');
    });

    it('moves no key when the clip opens the buzzer', () => {
      const html = remote(asked, { clip: clipOf() });
      const before = remote(makeQuestionView(), { clip: clipOf() });
      expect(keyOf(before, 'Open buzzer')).toContain('h-24');
      expect(html).toMatch(/<p class="[^"]*h-24[^"]*">The buzzer is open</);
    });

    it('says when the file was deleted', () => {
      const html = remote(asked, { clip: clipOf({ file: null }) });
      expect(html).toContain('This clip cannot be played');
      expect(keyOf(html, 'Pause')).toBe('');
    });
  });

  it('shows an error on red, not as red text', () => {
    host.errorCode = 'notFound';
    const alert = /<p role="alert"[^>]*>[^<]+</.exec(remote(makeView()))?.[0];
    expect(alert).toContain('bg-destructive');
    expect(alert).not.toContain('text-destructive');
  });
});

describe('the light screens', () => {
  const cell: PackContent['rounds'][0]['themes'][0]['cells'][0] = {
    type: 'normal',
    price: 100,
    question: 'Q',
    answer: 'A',
  };
  const pack: PackContent = {
    title: 'Pack',
    rounds: [
      {
        name: 'Round 1',
        themes: [{ name: 'Beavers', cells: [cell, { ...cell, answer: '' }] }],
      },
    ],
  };

  it('are the list of games, in both languages', () => {
    for (const initialLanguage of ['en', 'ru'] as const) {
      const html = renderToStaticMarkup(
        createElement(GamesScreen, {
          games: [{ id: 'g', title: 'Pack', joinCode: '9QPP', phase: 'lobby' }],
          packs: [{ id: 'p', title: 'Pack', problemCount: 3 }],
          initialLanguage,
        })
      );
      expect(rootOf(html)).toContain('data-theme="pine-light"');
      expect(rootOf(html)).not.toMatch(/\bdark\b/);
      for (const part of ['/host/svoyak/g/tv', '/host/svoyak/g/remote', '9QPP'])
        expect(html).toContain(part);
    }
  });

  it('are the pack editor, with a red key for a cell with a mistake', () => {
    const html = renderToStaticMarkup(
      createElement(PackEditor, {
        packId: 'p',
        savedContent: pack,
        savedClips: { clips: [], usedBytes: 0 },
        initialLanguage: 'en',
      })
    );
    expect(rootOf(html)).toContain('data-theme="pine-light"');
    const [good, bad] = html.match(/<button[^>]*Beavers, 100[^>]*>/g) ?? [];
    expect(good).not.toContain('destructive)');
    expect(bad).toContain('has a mistake');
    expect(bad).toContain('[--side:var(--destructive)]');
  });

  it('mark a special cell in the grid, and offer its kind', () => {
    const themes = [
      { name: 'Beavers', cells: [{ ...cell, type: 'thief' as const }] },
    ];
    const savedContent = { ...pack, rounds: [{ name: 'Round 1', themes }] };
    const html = renderToStaticMarkup(
      createElement(PackEditor, {
        packId: 'p',
        savedContent,
        savedClips: { clips: [], usedBytes: 0 },
        initialLanguage: 'en',
      })
    );
    expect(html).toContain('aria-label="Beavers, 100, Beaver Thief"');
  });

  it('ask how many surprises a round has, and warn of a late swap', () => {
    const cells = [{ ...cell, type: 'swap' as const }, cell];
    const round = { name: 'Round 1', themes: [{ name: 'Beavers', cells }] };
    const editorOf = (rounds: PackContent['rounds']) =>
      renderToStaticMarkup(
        createElement(PackEditor, {
          packId: 'p',
          savedContent: { ...pack, rounds },
          savedClips: { clips: [], usedBytes: 0 },
          initialLanguage: 'en',
        })
      );
    const late = editorOf([{ ...round, surprises: 1 }]);
    expect(late).toMatch(
      /<label[^>]*><input[^>]*value="1"[^>]*\/><span>Random Surprises/
    );
    const warning = 'Beaver Swap: in the last round it may decide the game';
    expect(late).toContain(warning);
    const last = { ...round, themes: [{ name: 'Lakes', cells: [cell] }] };
    expect(editorOf([round, last])).not.toContain(warning);
  });

  it.each([
    ['normal', undefined, []],
    ['bonus', undefined, ['The points go to', 'Empty means the price: 100']],
    ['bonus', -50, ['value="-50"']],
    ['double', undefined, ['both count double']],
  ] as const)('ask for what a %s cell needs (%s)', (type, points, parts) => {
    const html = renderToStaticMarkup(
      createElement(PackTypeBox, {
        cell: { ...cell, type, points },
        onChange: () => undefined,
        text: svoyakText.en,
      })
    );
    expect(html).toContain('Kind of question');
    for (const part of parts) expect(html).toContain(part);
    expect(html.includes('Points of the gift')).toBe(type === 'bonus');
  });

  it('list the mistakes in red', () => {
    const broken = { ...pack, title: '' };
    const { problems } = readPack(JSON.stringify(broken));
    expect(problems.length).toBeGreaterThan(0);
    const html = renderToStaticMarkup(
      createElement(PackProblems, { problems, language: 'en' })
    );
    expect(html).toMatch(/<h2[^>]*text-destructive[^>]*>/);
    expect(html.split('<li').length - 1).toBe(problems.length);
  });
});

describe('a key', () => {
  it('takes a player’s colour before its own', () => {
    const html = renderToStaticMarkup(
      createElement(KeyButton, { tone: 'danger', seat: { color: 1 } }, 'Go')
    );
    expect(html).toContain(`--pc:${LENA}`);
    expect(html).not.toContain('bg-destructive');
  });
});

describe('the pine colours', () => {
  const css = readFileSync('src/app/globals.css', 'utf8');
  /** The hex tokens of the first block whose selector has `selector`. */
  const tokens = (selector: string): Record<string, string> => {
    const from = css.indexOf(selector);
    const block = css.slice(css.indexOf('{', from), css.indexOf('}', from));
    return Object.fromEntries(
      [...block.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map(
        ([, name, hex]) => [name, hex]
      )
    );
  };
  const light = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const part = parseInt(hex.slice(at, at + 2), 16) / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string): number => {
    const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };

  it.each(["[data-theme='pine']", "[data-theme='pine-light']"])(
    'can be read with %s',
    (selector) => {
      const t = tokens(selector);
      const pairs = [
        ['foreground', 'background'],
        ['foreground', 'card'],
        ['muted-foreground', 'background'],
        ['muted-foreground', 'card'],
        ['primary-foreground', 'primary'],
        ['pine-key-ink', 'pine-key'],
        ['pine-ink', 'pine-good'],
        // The error box and the "Wrong" key
        ['pine-danger-ink', 'destructive'],
      ];
      for (const [ink, paper] of pairs)
        expect(
          contrast(t[ink], t[paper]),
          `${ink} on ${paper}`
        ).toBeGreaterThan(4.5);
    }
  );

  it('allow red text on the light screens only', () => {
    const red = (selector: string) => {
      const { destructive, background, card } = tokens(selector);
      return Math.min(
        contrast(destructive, background),
        contrast(destructive, card)
      );
    };
    expect(red("[data-theme='pine-light']")).toBeGreaterThan(4.5);
    expect(red("[data-theme='pine']")).toBeLessThan(4.5);
    expect(ALERT).toContain('text-pine-danger-ink');
  });
});
