export const SVOYAK_ERROR_CODES = [
  'notFound',
  'nameTaken',
  'gameFull',
  'gameOver',
  'stale',
  'nothingToUndo',
  'busy',
  'notNow',
  'packIncomplete',
  'packInvalid',
  'tooManyPacks',
  'clipType',
  'clipTooBig',
  'clipsFull',
  'clipMissing',
  'clipInUse',
] as const;

export type SvoyakErrorCode = (typeof SVOYAK_ERROR_CODES)[number];

/**
 * A refusal of the svoyak mode. People see a text chosen by `code`, in their
 * language; `message` is for logs and developers.
 */
export class SvoyakError extends Error {
  constructor(
    readonly code: SvoyakErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'SvoyakError';
  }
}
