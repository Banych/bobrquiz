import { describe, expect, it } from 'vitest';
import { linkTrouble, shownLink } from '@lib/svoyak-answer-link';

const ID = 'dQw4w9WgXcQ';
const playerOf = (link: Parameters<typeof shownLink>[0]) => {
  const shown = shownLink(link);
  if (shown?.kind !== 'youtube') throw new Error(`Not YouTube: ${link.url}`);
  return new URL(shown.src);
};

describe('shownLink', () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?app=desktop&v=${ID}&list=PL1`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://music.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}?si=abc`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/live/${ID}`,
    `https://www.youtube.com/embed/${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
  ])('plays %s in the player of YouTube', (url) => {
    const { origin, pathname, searchParams } = playerOf({ url });
    expect(origin).toBe('https://www.youtube-nocookie.com');
    expect(pathname).toBe(`/embed/${ID}`);
    expect(searchParams.get('autoplay')).toBe('1');
    expect(searchParams.has('start')).toBe(false);
    expect(searchParams.has('end')).toBe(false);
  });

  it('plays the chosen seconds', () => {
    const url = `https://youtu.be/${ID}?t=7`;
    const { searchParams } = playerOf({ url, from: 42, to: 55 });
    expect(searchParams.get('start')).toBe('42');
    expect(searchParams.get('end')).toBe('55');
  });

  it.each([
    ['t=42', '42'],
    ['t=42s', '42'],
    ['t=1m2s', '62'],
    ['t=1h2m3s', '3723'],
    ['start=9', '9'],
    ['t=soon', null],
    ['t=', null],
  ])('starts where the link itself says: %s', (query, start) => {
    const { searchParams } = playerOf({
      url: `https://youtu.be/${ID}?${query}`,
    });
    expect(searchParams.get('start')).toBe(start);
  });

  it('forgets an end before the start that the link says', () => {
    const { searchParams } = playerOf({
      url: `https://youtu.be/${ID}?t=60`,
      to: 50,
    });
    expect(searchParams.get('start')).toBe('60');
    expect(searchParams.has('end')).toBe(false);
  });

  it.each(['jpg', 'JPEG', 'png', 'gif', 'webp', 'avif', 'svg'])(
    'shows a picture: .%s',
    (ending) => {
      const url = `https://example.com/a/beaver.${ending}?size=big#top`;
      expect(shownLink({ url })).toEqual({ kind: 'image', url });
    }
  );

  it.each([
    'https://example.com/beavers',
    'https://example.com/?file=beaver.jpg',
    'https://vimeo.com/1234',
    // Not a video, or not of YouTube
    'https://www.youtube.com/@beavers',
    'https://www.youtube.com/watch?v=short',
    `https://www.youtube.com/watch?v=${ID}%22%3E`,
    `https://youtube.com.example.com/watch?v=${ID}`,
    `https://example.com/watch?v=${ID}`,
  ])('opens anything else in a tab: %s', (url) =>
    expect(shownLink({ url })).toEqual({ kind: 'site', url })
  );

  it.each([
    ['https:/example.com/a.png', 'https://example.com/a.png'],
    ['https:example.com/a', 'https://example.com/a'],
  ])('leads where it was checked to lead: %s', (url, read) =>
    expect(shownLink({ url })).toMatchObject({ url: read })
  );

  it.each([
    'http://example.com/a.jpg',
    'javascript:alert(1)',
    'data:text/html,x',
    'beaver',
    '',
  ])('shows nothing for %j', (url) => expect(shownLink({ url })).toBeNull());
});

describe('linkTrouble', () => {
  const url = 'https://example.com';
  it.each([
    [{ url }, null],
    [{ url, from: 0, to: 1 }, null],
    [{ url: 'http://example.com' }, 'notHttps'],
    [{ url: 'beaver' }, 'notHttps'],
    [{ url, from: 5, to: 5 }, 'endsTooEarly'],
    [{ url, to: 0 }, 'endsTooEarly'],
    [{ url: `https://youtu.be/${ID}?t=60`, to: 50 }, 'endsTooEarly'],
    [{ url: `https://youtu.be/${ID}?t=60`, from: 1, to: 50 }, null],
    [{ url: 'https://example.com/?t=60', to: 50 }, null],
    [{ url: `${url}/${'a'.repeat(480)}` }, null],
    [{ url: `${url}/${'a'.repeat(481)}` }, 'tooLong'],
  ] as const)('%j: %s', (link, trouble) =>
    expect(linkTrouble(link)).toBe(trouble)
  );
});
