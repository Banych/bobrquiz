import { MAX_LINK } from '@application/dtos/svoyak-pack.dto';
import type { AnswerLink } from '@application/dtos/svoyak.dto';

/** What the TV makes of a link on the right answer. */
export type ShownLink =
  | { kind: 'youtube'; src: string }
  | { kind: 'image'; url: string }
  /** Many sites refuse to be shown inside another page. */
  | { kind: 'site'; url: string };

const httpsUrl = (text: string): URL | null => {
  const url = URL.canParse(text) ? new URL(text) : null;
  return url?.protocol === 'https:' ? url : null;
};

const YOUTUBE = /^(?:(?:www|m|music)\.)?youtube(?:-nocookie)?\.com$/;
const VIDEO_ID = /^[\w-]{11}$/;

const videoId = ({ hostname, pathname, searchParams }: URL): string | null => {
  let id: string | null | undefined;
  if (hostname === 'youtu.be') id = pathname.slice(1);
  else if (YOUTUBE.test(hostname))
    id =
      pathname === '/watch'
        ? searchParams.get('v')
        : /^\/(?:embed|shorts|live)\/([^/]+)\/?$/.exec(pathname)?.[1];
  return id && VIDEO_ID.test(id) ? id : null;
};

/** "Copy at the current time" writes 62, 62s or 1m2s. */
const ownStart = ({ searchParams }: URL): number | undefined => {
  const time = searchParams.get('t') ?? searchParams.get('start');
  const parts = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(time ?? '');
  if (!time || !parts) return undefined;
  const [hours, minutes, seconds] = parts.slice(1).map((n) => Number(n ?? 0));
  return hours * 3600 + minutes * 60 + seconds;
};

const IMAGE = /\.(?:jpe?g|png|gif|webp|avif|svg)$/i;

/** Null when it is no `https` link. */
export const shownLink = ({ url, from, to }: AnswerLink): ShownLink | null => {
  const parsed = httpsUrl(url);
  if (!parsed) return null;
  const id = videoId(parsed);
  if (!id) {
    // As it was read here: a page reads "https:/x" as an address of its own site
    return {
      kind: IMAGE.test(parsed.pathname) ? 'image' : 'site',
      url: parsed.href,
    };
  }
  // Only the checked id of the link gets into the address of the player
  const start = from ?? ownStart(parsed);
  const query = new URLSearchParams({
    autoplay: '1',
    playsinline: '1',
    rel: '0',
  });
  if (start !== undefined) query.set('start', String(start));
  if (to !== undefined && to > (start ?? 0)) query.set('end', String(to));
  return {
    kind: 'youtube',
    src: `https://www.youtube-nocookie.com/embed/${id}?${query}`,
  };
};

/** What the host has to put right. */
export const linkTrouble = ({
  url,
  from,
  to,
}: AnswerLink): 'notHttps' | 'tooLong' | 'endsTooEarly' | null => {
  const parsed = httpsUrl(url);
  if (!parsed) return 'notHttps';
  if (url.length > MAX_LINK) return 'tooLong';
  const start = from ?? (videoId(parsed) ? ownStart(parsed) : undefined) ?? 0;
  return to !== undefined && to <= start ? 'endsTooEarly' : null;
};
