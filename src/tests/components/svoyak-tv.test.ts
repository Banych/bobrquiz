import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AnswerLink,
  OpenClip,
  PublicView,
} from '@application/dtos/svoyak.dto';
import { TvPhase } from '@components/svoyak/tv-screen';
import { firstShow, nextShow } from '@lib/svoyak-show';
import { svoyakText } from '@lib/svoyak-text';
import { makeQuestionView, makeView } from '../lib/svoyak-fixtures';

const LENA = '#ffab9f';
const winner = { seatId: 'lena', reactionMs: 310 };
const open = makeQuestionView({ openingId: 'o1' }, { version: 2 });
const pressed = makeQuestionView({ openingId: 'o1', winner }, { version: 3 });
const lenaAt = (score: number) =>
  makeView().seats.map((seat) =>
    seat.id === 'lena' ? { ...seat, score } : seat
  );
const right = makeQuestionView(
  { revealed: true },
  { version: 4, chooser: 'lena', seats: lenaAt(300) }
);

/** The TV after these states, the last one on the screen. */
const render = (
  views: [PublicView, ...PublicView[]],
  answer: string | null = null,
  language: 'en' | 'ru' = 'en',
  clip: OpenClip | null = null,
  answerLink: AnswerLink | null = null
): string => {
  const [first, ...rest] = views;
  return renderToStaticMarkup(
    createElement(TvPhase, {
      view: {
        public: views.at(-1) ?? first,
        questionText: 'Что строят бобры?',
        answer,
        clip,
        answerLink,
        wroteCount: 0,
        written: [],
        loadAhead: [],
      },
      clips: {
        isWaiting: false,
        addressOf: (url) => `blob:${url}`,
        spotOf: () => undefined,
        onMoved: vi.fn(),
        onStarted: vi.fn(),
        onStopped: vi.fn(),
      },
      show: rest.reduce(nextShow, firstShow(first)),
      text: svoyakText[language],
    })
  );
};
const layer = (html: string, name: string): string | undefined =>
  new RegExp(`<div data-m="${name}"[^>]*>`).exec(html)?.[0];
const count = (html: string, part: string): number =>
  html.split(part).length - 1;
const crowd = (length: number) =>
  Array.from({ length }, (_, index) => ({
    id: `s${index}`,
    name: `Игрок ${index}`,
    score: index * 100,
    tested: false,
    color: index,
  }));

beforeEach(() =>
  vi.stubGlobal('window', { location: { origin: 'https://bobrquiz.com' } })
);
afterEach(() => vi.unstubAllGlobals());

describe('the TV', () => {
  it('shows the way in and who has tested the button', () => {
    const html = render([makeView({ phase: 'lobby' })]);
    expect(html).toContain('bobrquiz.com/svoyak');
    expect(html).toContain('ABCD');
    expect(count(html, 'button works')).toBe(1);
    expect(html).toContain(LENA);
  });

  it('shows the board: played keys without a price, and the small QR', () => {
    const html = render([makeView()], null, 'ru');
    expect(html).toContain('Раунд 1 из 1');
    expect(html).toContain('Выбирает Миша');
    expect(count(html, 'data-m="key"')).toBe(3);
    expect(count(html, 'bg-pine-down')).toBe(1);
    expect(html).toContain('Код для входа с телефона');
  });

  it('shows the rule of a round only as the round starts', () => {
    const lobby = makeView({ phase: 'lobby' });
    const next = makeView({ version: 2, noMinus: true });
    const html = render([lobby, next], null, 'ru');
    expect(layer(html, 'rules')).toContain('circle(0)');
    expect(html).toContain('За неверный ответ очки не снимают');
    expect(html).toContain('Раунд 1 из 1 · Без минуса');
    // Without motion the rule is read in the heading
    expect(html).toMatch(/motion-reduce:not-sr-only[^>]*> За неверный ответ/);
    expect(layer(render([next]), 'rules')).toBeUndefined();
    const usual = makeView({ version: 2 });
    expect(layer(render([lobby, usual]), 'rules')).toBeUndefined();
  });

  it('shows both rules of a round, one after the other', () => {
    const lobby = makeView({ phase: 'lobby' });
    const next = makeView({ version: 2, noMinus: true, surprises: 3 });
    const html = render([lobby, next], null, 'ru');
    expect(html).toContain('Раунд 1 из 1 · Без минуса · Сюрпризы: 3');
    expect(count(html, 'Вопросов с сюрпризом: 3')).toBe(2);
    const alone = render([lobby, makeView({ version: 2, surprises: 1 })]);
    expect(layer(alone, 'rules')).toBeDefined();
    expect(alone).toContain('Questions with a surprise: 1');
    expect(alone).not.toContain('No Minus');
  });

  it('gives a long list of players the place of the small QR', () => {
    const html = render([makeView({ seats: crowd(30) })]);
    expect(count(html, 'data-m="rank"')).toBe(30);
    expect(html).not.toContain('QR code');
  });

  it('keeps the board under a question that has just opened', () => {
    const opened = makeQuestionView(
      {},
      {
        version: 2,
        board: makeView().board.map((row, index) =>
          index === 0
            ? { ...row, cells: row.cells.map((c) => ({ ...c, used: true })) }
            : row
        ),
      }
    );
    const html = render([makeView(), opened]);
    expect(html).toContain('data-cell="0.1"');
    expect(html).toContain('Что строят бобры?');
    expect(render([opened])).not.toContain('data-m="key"');
  });

  it('says when to press', () => {
    const html = render([open]);
    expect(html).toContain('Press!');
    expect(layer(html, 'press')).toBeUndefined();
  });

  it('fills with the colour, name and time of the first press', () => {
    const html = render([open, pressed]);
    expect(layer(html, 'press')).toContain(LENA);
    expect(layer(html, 'question')).toContain('aria-hidden');
    expect(html).toContain('0.31 s');
    expect(html).toContain('Lena answers'.replace('Lena', 'Лена'));
    expect(html).not.toContain('Press!');
  });

  it('keeps the colour until the answer arrives, and under it', () => {
    const waiting = render([open, pressed, right]);
    expect(layer(waiting, 'press')).toContain(LENA);
    // Still as it was at the press: the new score comes with the answer
    expect(waiting.split('data-m="press"')[1]).toContain('>100<');
    expect(waiting).toContain('0.31 s');
    const html = render([open, pressed, right], 'Плотины');
    expect(layer(html, 'answer-slide')).toContain(LENA);
    expect(html).toContain('Плотины');
    expect(html).toContain('Лена +200');
  });

  it('is plain pine when it opens on a shown answer', () => {
    const html = render([right], 'Плотины');
    expect(layer(html, 'answer-slide')).not.toContain(LENA);
    expect(html).toContain('Плотины');
  });

  it('lets the colour of a wrong answer drain, hidden from readers', () => {
    const wrong = makeQuestionView(
      { openingId: 'o2', mayPress: ['misha'] },
      { version: 4, seats: lenaAt(-100) }
    );
    const html = render([open, pressed, wrong]);
    expect(layer(html, 'press')).toBeUndefined();
    expect(layer(html, 'drain')).toContain('aria-hidden="true"');
    expect(layer(html, 'drain')).toContain('circle(0)');
    expect(html).toContain('Press!');
  });

  it('drains also over the answer that the last wrong one reveals', () => {
    const last = makeQuestionView(
      { revealed: true },
      { version: 4, seats: lenaAt(-100) }
    );
    expect(layer(render([open, pressed, last]), 'drain')).toContain(LENA);
    const html = render([open, pressed, last], 'Плотины');
    expect(layer(html, 'drain')).toContain(LENA);
    expect(layer(html, 'answer-slide')).not.toContain(LENA);
  });

  describe('with a clip', () => {
    const clipOf = (
      kind: 'sound' | 'video' | 'image',
      startId = 's1'
    ): OpenClip => ({
      startId,
      playing: true,
      file: { kind, url: `https://files/${kind}` },
    });

    it('plays the loaded file, with the question below', () => {
      const html = render([open], null, 'en', clipOf('sound'));
      expect(html).toContain('<audio src="blob:https://files/sound"');
      expect(html).toContain('Что строят бобры?');
      expect(html).toContain('Press!');
      expect(render([open], null, 'en', clipOf('video'))).toContain('<video');
    });

    it('stays above the colour of the one who answers', () => {
      const html = render([open, pressed], null, 'en', clipOf('image'));
      expect(layer(html, 'press')).toContain(LENA);
      expect(html.indexOf('data-m="clip"')).toBeGreaterThan(
        html.indexOf('data-m="press"')
      );
      expect(count(html, '<img')).toBe(1);
      expect(html).toContain('alt="Picture for the question"');
      expect(html).toContain('Что строят бобры?');
    });

    it('of the answer is shown with the answer and the points', () => {
      const html = render(
        [open, pressed, right],
        'Плотины',
        'en',
        clipOf('image', 's2')
      );
      expect(html).toContain('alt="Picture for the answer"');
      expect(html).toContain('Плотины');
      expect(html).toContain('Лена +200');
    });

    it('is smaller above many players', () => {
      const heights = [12, 24, 30].map((players) => {
        const view = { ...open, seats: crowd(players) };
        const html = render([view], null, 'en', clipOf('image'));
        return layer(html, 'clip')?.match(/ h-\[(\d+)vmin\]/)?.[1];
      });
      expect(heights).toEqual(['48', '42', '36']);
    });

    it('says when the file was deleted, and the question goes on', () => {
      const gone = { ...clipOf('sound'), file: null };
      const html = render([open], null, 'en', gone);
      expect(html).toContain('This clip cannot be played');
      expect(html).toContain('Что строят бобры?');
      expect(html).not.toContain('<audio');
    });
  });

  describe('with a link on the answer', () => {
    const withLink = (url: string, answer: string | null = 'Плотины') =>
      render([open, pressed, right], answer, 'en', null, { url });

    it('shows a picture beside the answer and the points', () => {
      const html = withLink('https://example.com/dam.jpg');
      expect(html).toContain('src="https://example.com/dam.jpg"');
      expect(html).toContain('Плотины');
      expect(html).toContain('Лена +200');
    });

    it('opens a page in a tab that knows nothing of the game', () => {
      const html = withLink('https://example.com/dams?a=1');
      const button = /<a [^>]*>/.exec(html)?.[0];
      expect(button).toContain('href="https://example.com/dams?a=1"');
      expect(button).toContain('target="_blank"');
      expect(button).toContain('rel="noopener noreferrer"');
      expect(html).toContain('Плотины');
      // The layer of a clip lets clicks through; this one must not
      expect(layer(html, 'link')).not.toContain('pointer-events-none');
    });

    it('leaves the video its place until the sound of the answer is over', () => {
      const html = withLink('https://youtu.be/dQw4w9WgXcQ');
      expect(layer(html, 'link')).toBeDefined();
      expect(html).not.toContain('<iframe');
      expect(html).toContain('Плотины');
    });

    it('waits for the answer, and stays away without a link', () => {
      const url = 'https://example.com/dam.jpg';
      expect(layer(withLink(url, null), 'link')).toBeUndefined();
      const html = render([open, pressed, right], 'Плотины');
      expect(layer(html, 'link')).toBeUndefined();
    });
  });

  describe('a special cell', () => {
    it('is a full-screen surprise with its rule, without the question', () => {
      const surprise = makeQuestionView({ special: 'thief', intro: true });
      const html = render([surprise], null, 'ru');
      expect(layer(html, 'special')).toBeDefined();
      expect(html).toContain('Бобр-воришка');
      expect(html).toContain('За верный ответ очки заберут у лидера');
      expect(html).not.toContain('Что строят бобры?');
      expect(layer(html, 'question')).toBeUndefined();
    });

    it('is named over its question, and says who was robbed', () => {
      const thief = { special: 'thief' as const };
      const asked = makeQuestionView({ ...thief, openingId: 'o1' });
      expect(render([asked])).toContain('Бобры · 200 · Beaver Thief');
      const over = makeQuestionView(
        { ...thief, revealed: true, robbed: 'misha' },
        { version: 4, chooser: 'lena', seats: lenaAt(300) }
      );
      const won = { ...pressed, question: { ...pressed.question!, ...thief } };
      const html = render([asked, won, over], 'Плотины');
      expect(html).toContain('Лена +200 · Миша −200');
      expect(layer(html, 'answer-slide')).toContain(LENA);
      // A TV that was loaded again does not know who took them
      const reloaded = render([over], 'Плотины');
      expect(reloaded).toContain('Плотины');
      expect(reloaded).not.toContain('Миша −200');
    });

    it('shows the changed scores in the place of points', () => {
      const swap = { special: 'swap' as const };
      const asked = makeQuestionView({ ...swap, openingId: 'o1' });
      const won = { ...pressed, question: { ...pressed.question!, ...swap } };
      const changed = [
        { seatId: 'lena', from: 100, to: -300 },
        { seatId: 'misha', from: -300, to: 100 },
      ];
      const over = makeQuestionView(
        { ...swap, revealed: true, changed, changedBy: 'lena' },
        { version: 4, chooser: 'lena', seats: lenaAt(-300) }
      );
      const line = 'Лена 100 → −300 · Миша −300 → 100';
      const html = render([asked, won, over], 'Плотины');
      expect(html).toContain(line);
      expect(html).not.toContain('Лена −400');
      expect(layer(html, 'answer-slide')).toContain(LENA);
      // Also on a TV that was loaded again
      expect(render([over], 'Плотины')).toContain(line);
    });

    it('names who got the question from the bag, with no colour over it', () => {
      const given = makeQuestionView({ special: 'cat', answerer: 'lena' });
      const html = render([given]);
      expect(html).toContain('Что строят бобры?');
      expect(html).toContain('Лена answers');
      expect(html).not.toContain('Press!');
      expect(layer(html, 'press')).toBeUndefined();
    });

    it('shows the price as it falls, and as it was at the press', () => {
      const melt = { special: 'melt' as const, openingId: 'o1', price: 500 };
      const falling = makeQuestionView({
        ...melt,
        leak: { full: 500, ms: 0, openMs: 5000 },
      });
      const html = render([falling], null, 'ru');
      expect(html).toContain('Бобры · 400 · Плотина течёт');
      const stopped = makeQuestionView(
        {
          ...melt,
          price: 300,
          winner,
          leak: { full: 500, ms: 10_000, openMs: 0 },
        },
        { version: 2 }
      );
      expect(render([falling, stopped], null, 'ru')).toContain('Бобры · 300');
    });

    it('says in a round without minus that its rule is only half true', () => {
      const surprise = { special: 'double' as const, intro: true };
      const rule = 'A wrong answer costs nothing';
      expect(render([makeQuestionView(surprise)])).not.toContain(rule);
      expect(render([makeQuestionView(surprise, { noMinus: true })])).toContain(
        rule
      );
    });

    it('keeps the old score until a gift is shown', () => {
      const gift = { special: 'bonus' as const };
      const before = makeQuestionView({ ...gift }, { seats: lenaAt(100) });
      const after = makeQuestionView(
        { ...gift, revealed: true, gift: { seatId: 'lena', points: 777 } },
        { version: 4, seats: lenaAt(877) }
      );
      expect(render([before, after])).not.toContain('877');
      expect(render([before, after], '')).toContain('877');
    });

    const given = (points: number) =>
      makeQuestionView({
        special: 'bonus',
        revealed: true,
        gift: { seatId: 'lena', points },
      });

    it('shows what a gift brought in the place of an answer', () => {
      const html = render([given(-300)], '');
      expect(html).toMatch(/<h1 data-m="answer"[^>]*>Лена −300</);
      expect(html).not.toContain('Right answer');
      expect(layer(html, 'answer-slide')).toContain(LENA);
      const withAnswer = render([given(500)], 'Плотины');
      expect(withAnswer).toMatch(/<h1 data-m="answer"[^>]*>Плотины</);
      expect(withAnswer).toContain('Лена +500');
    });

    it('stays plain when the gift brought nothing', () => {
      const html = render([given(0)], '');
      expect(html).toMatch(/<h1 data-m="answer"[^>]*>No points</);
      expect(layer(html, 'answer-slide')).not.toContain(LENA);
    });
  });

  it('uses its own texts in the warm-up', () => {
    const html = render([makeQuestionView({ theme: null, warmUp: true })]);
    expect(html).toContain(svoyakText.en.warmUp.question);
    expect(html).not.toContain('Что строят бобры?');
  });

  it.each([0, 1, 12, 30])('shows the table of %i players', (players) => {
    const html = render([
      makeView({ phase: 'roundEnd', seats: crowd(players) }),
    ]);
    expect(count(html, 'data-m="row"')).toBe(players);
  });

  it.each([
    [0, 0, 0],
    [2, 2, 0],
    [30, 3, 27],
  ])('puts %i players on the podium and below it', (players, top, rest) => {
    const html = render([
      makeView({ phase: 'finished', seats: crowd(players) }),
    ]);
    expect(count(html, 'data-m="podium"')).toBe(top);
    expect(count(html, 'data-m="strip"')).toBe(rest);
  });

  it('gives equal scores the same step', () => {
    const seats = crowd(3).map((seat) => ({ ...seat, score: 100 }));
    const html = render([makeView({ phase: 'finished', seats })]);
    expect(count(html, 'h-[92%]')).toBe(3);
  });
});
