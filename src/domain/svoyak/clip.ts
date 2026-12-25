import {
  detectImageType,
  type ImageType,
} from '@domain/value-objects/media-file';
import type { ClipRef, PackContent } from '@domain/svoyak/pack';

/**
 * Rules for the sounds, videos and pictures of a pack, in the `svoyak-clips`
 * bucket. Spec: docs/progress/plans/2026-12-25-svoyak-clips-upload-design.md
 */

/** The bucket has the same limit (docs/guides/MEDIA-UPLOADS.md). */
export const MAX_CLIP_BYTES = 25 * 1024 * 1024;
/** Across all packs of a host. */
export const MAX_CLIP_BYTES_PER_OWNER = 400 * 1024 * 1024;
export const MAX_CLIPS_PER_OWNER = 200;
/** An upload address works for 2 hours, so by then nothing more can arrive. */
export const UNFINISHED_CLIP_MS = 3 * 60 * 60 * 1000;
/** Enough of a file to know its type. */
export const CLIP_HEAD_BYTES = 4096;

export type ClipKind = 'image' | 'video' | 'sound';
export type ClipContentType =
  | ImageType['contentType']
  | 'video/mp4'
  | 'video/webm'
  | 'audio/mpeg'
  | 'audio/mp4';

const CLIP_TYPES: Record<
  ClipContentType,
  { kind: ClipKind; extension: string }
> = {
  'image/jpeg': { kind: 'image', extension: 'jpg' },
  'image/png': { kind: 'image', extension: 'png' },
  'image/gif': { kind: 'image', extension: 'gif' },
  'image/webp': { kind: 'image', extension: 'webp' },
  'video/mp4': { kind: 'video', extension: 'mp4' },
  'video/webm': { kind: 'video', extension: 'webm' },
  'audio/mpeg': { kind: 'sound', extension: 'mp3' },
  'audio/mp4': { kind: 'sound', extension: 'm4a' },
};

export const isClipContentType = (type: string): type is ClipContentType =>
  Object.hasOwn(CLIP_TYPES, type);

export const clipKind = (type: ClipContentType): ClipKind =>
  CLIP_TYPES[type].kind;

/** The folder of a pack's files, with a trailing slash. */
export const clipFolder = (packId: string): string => `${packId}/`;

export const clipPath = (
  packId: string,
  random: string,
  type: ClipContentType
): string => `${clipFolder(packId)}${random}.${CLIP_TYPES[type].extension}`;

const textAt = (bytes: Uint8Array, from: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(from, from + length));

const SOUND_BRANDS = ['M4A ', 'M4B '];
/** Not `qt  ` (iPhone MOV), and not the brands of HEIC and AVIF pictures. */
const VIDEO_BRAND = /^(iso[m2-9]|mp4[12]|avc1|dash|MSNV|M4V[ HP])$/;

const detectMp4 = (bytes: Uint8Array): ClipContentType | null => {
  if (textAt(bytes, 4, 4) !== 'ftyp') return null;
  const brand = textAt(bytes, 8, 4);
  if (SOUND_BRANDS.includes(brand)) return 'audio/mp4';
  return VIDEO_BRAND.test(brand) ? 'video/mp4' : null;
};

/** The EBML header is the start of the file, and names the doctype. */
const EBML_HEADER_BYTES = 64;

const isWebm = (bytes: Uint8Array): boolean =>
  textAt(bytes, 0, 4) === '\x1a\x45\xdf\xa3' &&
  textAt(bytes, 0, EBML_HEADER_BYTES).includes('\x42\x82\x84webm');

const isMp3 = (bytes: Uint8Array): boolean => {
  if (textAt(bytes, 0, 3) === 'ID3') {
    // The tag's size is written in bytes below 0x80
    const size = bytes.subarray(6, 10);
    return size.length === 4 && size.every((byte) => byte < 0x80);
  }
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] >> 5 !== 0b111)
    return false;
  const version = (bytes[1] >> 3) & 0b11;
  const layer = (bytes[1] >> 1) & 0b11;
  const bitrate = bytes[2] >> 4;
  const sampleRate = (bytes[2] >> 2) & 0b11;
  return (
    version !== 0b01 &&
    layer === 0b01 &&
    bitrate !== 0 &&
    bitrate !== 0b1111 &&
    sampleRate !== 0b11
  );
};

/**
 * The type of a file by its first bytes, never by its name or by what the
 * browser says. Null for everything that is not accepted.
 */
export const detectClipType = (bytes: Uint8Array): ClipContentType | null => {
  const image = detectImageType(bytes);
  if (image) return image.contentType;
  if (isWebm(bytes)) return 'video/webm';
  if (isMp3(bytes)) return 'audio/mpeg';
  return detectMp4(bytes);
};

/** Every use of a clip in a pack, repeats included. */
export const clipRefs = ({ rounds }: PackContent): ClipRef[] =>
  rounds.flatMap(({ themes }) =>
    themes.flatMap(({ cells }) =>
      cells.flatMap(({ clip, answerClip }) => [
        ...(clip ? [clip] : []),
        ...(answerClip ? [answerClip] : []),
      ])
    )
  );
