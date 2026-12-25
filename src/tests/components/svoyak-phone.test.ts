import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { PublicSeat } from '@application/dtos/svoyak.dto';
import { JoinForm } from '@components/svoyak/join-form';
import { PhoneFace } from '@components/svoyak/phone-face';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const LENA = '#ffab9f';
const lena: PublicSeat = {
  id: 'lena',
  name: 'Лена',
  score: -100,
  tested: false,
  color: 1,
};
type Face = Parameters<typeof PhoneFace>[0];

const render = (over: Partial<Face> = {}): string =>
  renderToStaticMarkup(
    createElement(PhoneFace, {
      me: lena,
      message: { title: 'Press', detail: '', canTouch: true },
      tone: 'go',
      isTest: false,
      problem: null,
      language: 'en',
      setLanguage: vi.fn(),
      onTouch: vi.fn(),
      ...over,
    })
  );
const rootOf = (html: string): string => /^<main[^>]*>/.exec(html)?.[0] ?? '';
const keyOf = (html: string): string | undefined =>
  /<span data-m="buzzer"[^>]*>([^<]*)</.exec(html)?.[1];

describe('the phone', () => {
  it('shows the name, the score and the colour of its player', () => {
    const html = render();
    expect(rootOf(html)).toContain(LENA);
    expect(rootOf(html)).toContain('data-theme="pine"');
    expect(rootOf(html)).not.toMatch(/\bdark\b/);
    expect(html).toContain('Лена');
    expect(html).toContain('−100');
  });

  it('is one round key while the buzzer is open, and says it once', () => {
    const html = render();
    expect(keyOf(html)).toBe('Press');
    expect(html.split('Press').length - 1).toBe(1);
  });

  it('keeps the round key inside the button, so a tap beside it counts', () =>
    expect(render()).toMatch(/<button[^>]*>.*data-m="buzzer".*<\/button>/));

  it('asks for the button test over the key', () => {
    const message = {
      title: 'Проверь кнопку',
      detail: 'Нажми один раз',
      canTouch: true,
    };
    const html = render({ isTest: true, language: 'ru', message });
    expect(keyOf(html)).toBe('Жми');
    expect(html).toContain('Проверь кнопку');
    expect(html).toContain('Нажми один раз');
  });

  it.each(['wait', 'blocked', 'won'] as const)(
    'has words in place of the key when it is "%s"',
    (tone) => {
      const message = { title: 'Title', detail: 'Reason', canTouch: false };
      const html = render({ tone, message });
      expect(keyOf(html)).toBeUndefined();
      expect(html).toContain('Title');
      expect(html).toContain('Reason');
      expect(html).toContain('aria-disabled="true"');
    }
  );

  it('fills with the colour only while this player answers', () => {
    const isFilled = (over: Partial<Face>) =>
      rootOf(render(over)).includes('bg-(--pc)');
    expect(isFilled({ tone: 'won' })).toBe(true);
    expect(isFilled({ tone: 'wait' })).toBe(false);
    expect(isFilled({ tone: 'go' })).toBe(false);
  });

  it('still speaks to a removed player, who has no colour', () => {
    const message = { title: 'Removed', detail: '', canTouch: false };
    const html = render({ me: undefined, tone: 'wait', message });
    expect(html).toContain('Removed');
    expect(html).not.toContain('--pc:');
  });

  it('says what went wrong with a press', () =>
    expect(render({ problem: 'Not sent' })).toContain('Not sent'));
});

describe('the join page', () => {
  it('has the pine look, the code and the name in both languages', () => {
    const html = (language: 'en' | 'ru') =>
      renderToStaticMarkup(
        createElement(JoinForm, {
          initialCode: '9QPP',
          initialName: 'Миша',
          language,
          setLanguage: vi.fn(),
          notice: 'Notice',
          onJoined: vi.fn(),
        })
      );
    expect(rootOf(html('en'))).toContain('data-theme="pine"');
    expect(rootOf(html('en'))).not.toMatch(/\bdark\b/);
    expect(html('en')).toContain('Join the game');
    expect(html('ru')).toContain('Войти в игру');
    for (const part of ['9QPP', 'Миша', 'Notice'])
      expect(html('ru')).toContain(part);
  });
});
