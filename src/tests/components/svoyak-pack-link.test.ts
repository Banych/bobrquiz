import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AnswerLinkView } from '@components/svoyak/answer-link';
import { PackLinkBox } from '@components/svoyak/pack-link-box';
import { svoyakText } from '@lib/svoyak-text';

const { packs } = svoyakText.en;
const VIDEO = 'https://youtu.be/dQw4w9WgXcQ';

const box = (over: Partial<ComponentProps<typeof PackLinkBox>> = {}): string =>
  renderToStaticMarkup(
    createElement(PackLinkBox, {
      link: undefined,
      isUnused: false,
      heading: 'Beavers · 100',
      answer: 'Dams',
      onChange: vi.fn(),
      packs,
      ...over,
    })
  );

describe('the link box', () => {
  it('has only the field until there is a link', () => {
    const html = box();
    expect(html).toContain(packs.link.label);
    expect(html).not.toContain(packs.link.start);
    expect(html).not.toContain('<button');
  });

  it('asks for the seconds of a video only', () => {
    const video = box({ link: { url: VIDEO, from: 42 } });
    expect(video).toContain(packs.link.kinds.youtube);
    expect(video).toContain('value="42"');
    expect(video).toMatch(/<button[^>]*>Test link</);
    const picture = box({ link: { url: 'https://example.com/a.png' } });
    expect(picture).toContain(packs.link.kinds.image);
    expect(picture).not.toContain(packs.link.start);
    const page = box({ link: { url: 'https://example.com' } });
    expect(page).toContain(packs.link.kinds.site);
  });

  it('says what is wrong, and then has nothing to test', () => {
    const open = box({ link: { url: 'http://example.com' } });
    expect(open).toContain('must start with https://');
    expect(open).toContain('aria-invalid="true"');
    expect(open).not.toContain('Test link');
    // Pasted seconds of a page can be put right
    const page = box({ link: { url: 'https://example.com', from: 5, to: 5 } });
    expect(page).toContain(packs.link.endsTooEarly);
    expect(page).toContain(packs.link.end);
  });

  it('says that a clip takes its place', () =>
    expect(box({ link: { url: VIDEO }, isUnused: true })).toContain(
      packs.link.unused
    ));
});

describe('the shown link', () => {
  it('plays a video in the player of YouTube, by its id', () => {
    const html = renderToStaticMarkup(
      createElement(AnswerLinkView, {
        link: { url: VIDEO, from: 3, to: 9 },
        texts: packs.link,
      })
    );
    expect(html).toContain(
      'src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?'
    );
    expect(html).toContain('start=3&amp;end=9');
    expect(html).toContain('allow="autoplay;');
  });
});
