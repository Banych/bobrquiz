import { describe, expect, it } from 'vitest';
import {
  clipKind,
  clipPath,
  clipRefs,
  detectClipType,
  isClipContentType,
} from '@domain/svoyak/clip';
import { FILES } from './clip-files';
import { makeCell, makePack } from './fixtures';

describe('detectClipType', () => {
  it.each([
    ['mp4', 'video/mp4'],
    ['mp42', 'video/mp4'],
    ['m4v', 'video/mp4'],
    ['webm', 'video/webm'],
    ['m4a', 'audio/mp4'],
    ['mp3WithTag', 'audio/mpeg'],
    ['mp3', 'audio/mpeg'],
    ['mp3Mono22kHz', 'audio/mpeg'],
    ['jpeg', 'image/jpeg'],
    ['png', 'image/png'],
    ['gif', 'image/gif'],
    ['webp', 'image/webp'],
  ] as const)('knows %s', (file, type) => {
    expect(detectClipType(FILES[file])).toBe(type);
  });

  it.each([
    'mov',
    'heic',
    'avif',
    'mkv',
    'aac',
    'wav',
    'html',
    'svg',
    'utf16Text',
    'empty',
  ] as const)('refuses %s', (file) => {
    expect(detectClipType(FILES[file])).toBeNull();
  });

  it.each(['mp4', 'm4a', 'webm', 'mp3', 'mp3WithTag'] as const)(
    'refuses %s cut short',
    (file) => expect(detectClipType(FILES[file].subarray(0, 3))).toBeNull()
  );
});

describe('the types', () => {
  it('knows only its own', () => {
    expect(isClipContentType('audio/mpeg')).toBe(true);
    for (const type of ['text/html', 'image/svg+xml', 'toString', '']) {
      expect(isClipContentType(type), type).toBe(false);
    }
  });

  it('names the kind, and the file by its type', () => {
    expect(clipKind('image/webp')).toBe('image');
    expect(clipKind('video/webm')).toBe('video');
    expect(clipKind('audio/mp4')).toBe('sound');
    expect(clipPath('p1', 'abc', 'audio/mpeg')).toBe('p1/abc.mp3');
  });
});

describe('clipRefs', () => {
  it('finds the clips of questions and answers in every round', () => {
    const pack = makePack(2);
    pack.rounds[0].themes[1].cells[0] = makeCell(100, {
      clip: { id: 'c1', from: 1 },
      answerClip: { id: 'c2' },
    });
    pack.rounds[1].themes[0].cells[1] = makeCell(200, { clip: { id: 'c1' } });
    expect(clipRefs(pack)).toEqual([
      { id: 'c1', from: 1 },
      { id: 'c2' },
      { id: 'c1' },
    ]);
    expect(clipRefs(makePack())).toEqual([]);
  });
});
