/** The first bytes of real files. */
export const bytesOf = (...parts: (string | number[])[]): Uint8Array =>
  new Uint8Array(
    parts.flatMap((part) =>
      typeof part === 'string'
        ? [...part].map((char) => char.charCodeAt(0))
        : part
    )
  );

const ftyp = (brand: string) =>
  bytesOf([0, 0, 0, 0x20], 'ftyp', brand, [0, 0, 2, 0], 'isomiso2avc1mp41');
const webm = (doctype: string) =>
  bytesOf(
    [0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01],
    [0x42, 0xf7, 0x81, 0x01, 0x42, 0xf2, 0x81, 0x04, 0x42, 0xf3, 0x81, 0x08],
    [0x42, 0x82, 0x80 + doctype.length],
    doctype,
    [0x42, 0x87, 0x81, 0x04]
  );

export const FILES = {
  mp4: ftyp('isom'),
  mp42: ftyp('mp42'),
  m4v: ftyp('M4V '),
  m4a: ftyp('M4A '),
  mov: ftyp('qt  '),
  heic: ftyp('heic'),
  avif: ftyp('avif'),
  webm: webm('webm'),
  mkv: webm('matroska'),
  mp3WithTag: bytesOf('ID3', [4, 0, 0, 0, 0, 0x0b, 0x76], 'TIT2'),
  mp3: bytesOf([0xff, 0xfb, 0x90, 0x64, 0, 0, 0, 0]),
  mp3Mono22kHz: bytesOf([0xff, 0xf3, 0x40, 0xc4, 0, 0, 0, 0]),
  aac: bytesOf([0xff, 0xf1, 0x50, 0x80, 0, 0, 0, 0]),
  jpeg: bytesOf([0xff, 0xd8, 0xff, 0xe0]),
  png: bytesOf([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a]),
  gif: bytesOf('GIF89a'),
  webp: bytesOf('RIFF', [0, 0, 0, 0], 'WEBPVP8 '),
  wav: bytesOf('RIFF', [0, 0, 0, 0], 'WAVEfmt '),
  html: bytesOf('<!doctype html><script>alert(1)</script>'),
  svg: bytesOf('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  utf16Text: bytesOf([0xff, 0xfe, 0x3c, 0x00, 0x68, 0x00]),
  empty: bytesOf(),
};
