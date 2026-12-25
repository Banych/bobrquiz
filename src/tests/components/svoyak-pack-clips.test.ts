import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ClipView } from '@application/dtos/svoyak-clip.dto';
import type { PackContent } from '@application/dtos/svoyak-pack.dto';
import { PackClipBox } from '@components/svoyak/pack-clip-box';
import { PackClipList } from '@components/svoyak/pack-clip-list';
import { PackEditor } from '@components/svoyak/pack-editor';
import type { ClipTarget, PackClipsApi } from '@hooks/use-pack-clips';
import { makeCell } from '../domain/svoyak/fixtures';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const clipOf = (id: string, over: Partial<ClipView> = {}): ClipView => ({
  id,
  name: `${id}.mp3`,
  kind: 'sound',
  bytes: 3 * 1024 * 1024,
  url: `https://x.supabase.co/storage/v1/object/public/svoyak-clips/p/${id}`,
  ...over,
});
const SONG = clipOf('song');
const PHOTO = clipOf('photo', { name: 'photo.png', kind: 'image' });

const packOf = (...cells: ReturnType<typeof makeCell>[]): PackContent => ({
  title: 'Pack',
  rounds: [{ name: 'Round 1', themes: [{ name: 'Beavers', cells }] }],
});
const apiOf = (over: Partial<PackClipsApi> = {}): PackClipsApi => ({
  clips: [SONG, PHOTO],
  usedBytes: 6 * 1024 * 1024,
  upload: null,
  notice: null,
  removingId: null,
  start: vi.fn(),
  cancel: vi.fn(),
  dismiss: vi.fn(),
  detach: vi.fn(),
  remove: vi.fn(),
  ...over,
});

const HERE: ClipTarget = {
  position: { round: 0, theme: 0, cell: 0 },
  field: 'clip',
};
const box = (
  over: Partial<React.ComponentProps<typeof PackClipBox>> = {}
): string =>
  renderToStaticMarkup(
    createElement(PackClipBox, {
      target: HERE,
      clipRef: undefined,
      packClips: apiOf(),
      isStored: true,
      onChange: vi.fn(),
      language: 'en',
      ...over,
    })
  );

describe('the clip box', () => {
  it('has a button for a new clip, but only in a saved pack', () => {
    expect(box()).toMatch(/<button[^>]*>Add a sound, video or picture</);
    expect(box({ target: { ...HERE, field: 'answerClip' } })).toMatch(
      /<button[^>]*>Add a clip to the answer</
    );
    const unsaved = box({ isStored: false });
    expect(unsaved).toContain('Save the pack first');
    expect(unsaved).not.toContain('<button');
  });

  it('names the file, its size and what it is for', () => {
    const html = box({ clipRef: { id: 'song' } });
    for (const part of ['Sound for the question', 'song.mp3', '3.0 MB'])
      expect(html).toContain(part);
    expect(html).toContain('<audio');
    const target = { ...HERE, field: 'answerClip' as const };
    const picture = box({ target, clipRef: { id: 'photo' } });
    expect(picture).toContain('Picture for the answer');
    expect(picture).toContain(PHOTO.url);
  });

  it('says so when the file is gone, and still lets it be taken off', () => {
    const html = box({ clipRef: { id: 'gone' } });
    expect(html).toContain('is missing. Upload it again');
    expect(html).toContain('Take off');
  });

  it('shows an upload and its failure in its own cell only', () => {
    const upload = { name: 'a.mp3', percent: 43, isStopping: false };
    const mine = apiOf({ upload: { ...upload, target: HERE } });
    expect(box({ packClips: mine })).toContain('Uploading a.mp3: 43%');
    const target = { ...HERE, field: 'answerClip' as const };
    expect(box({ packClips: mine, target })).not.toContain('43%');

    const notice = { name: 'a.mov', target: HERE, errorCode: 'clipType' };
    const failed = apiOf({ notice });
    expect(box({ packClips: failed })).toContain('convert an iPhone MOV');
    expect(box({ packClips: failed, target })).not.toContain('iPhone');
  });
});

describe('the list of clips', () => {
  const list = (content: PackContent, saved = content) =>
    renderToStaticMarkup(
      createElement(PackClipList, {
        content,
        saved,
        packClips: apiOf(),
        onSelect: vi.fn(),
        language: 'en',
      })
    );
  const withSong = packOf(makeCell(300, { clip: { id: 'song' } }));

  it('shows the space, where each is used, and deletes only unused ones', () => {
    const html = list(withSong);
    expect(html).toContain('Clips of this pack: 2');
    expect(html).toContain('6.0 of 400 MB');
    expect(html).toContain('Beavers, 300');
    expect(html).toContain('aria-label="Delete the file: photo.png"');
    expect(html).not.toContain('Delete the file: song.mp3');
  });

  it('asks to save first when only the stored pack uses it', () => {
    const html = list(packOf(makeCell(300)), withSong);
    expect(html).toContain('Save the pack first');
    expect(html).not.toContain('Delete the file: song.mp3');
  });
});

describe('the pack editor', () => {
  const editor = (packId: string | null) =>
    renderToStaticMarkup(
      createElement(PackEditor, {
        packId,
        savedContent: packOf(
          makeCell(100, { clip: { id: 'song' }, answerClip: { id: 'photo' } }),
          makeCell(200)
        ),
        savedClips: { clips: [SONG, PHOTO], usedBytes: 0 },
        initialLanguage: 'en',
      })
    );

  it('marks the cells with a clip by kind', () => {
    const html = editor('p');
    expect(html).toContain('Beavers, 100, has a mistake, sound, picture"');
    expect(html).toContain('aria-label="Beavers, 200"');
  });

  it('lists the clips of a saved pack only', () => {
    expect(editor('p')).toContain('Clips of this pack: 2');
    expect(editor(null)).not.toContain('Clips of this pack');
  });
});
