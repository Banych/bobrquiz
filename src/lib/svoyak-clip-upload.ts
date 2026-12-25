import {
  CLIP_HEAD_BYTES,
  detectClipType,
  MAX_CLIP_BYTES,
  type ClipContentType,
  type ClipView,
  type ReservedClip,
} from '@application/dtos/svoyak-clip.dto';
import {
  cleanLine,
  isMissing,
  packPath,
  postSvoyak,
  sendSvoyak,
  SvoyakRequestError,
} from './svoyak-api';

/** The code of an upload that the host stopped: nothing to show. */
export const CANCELLED = 'cancelled';

/** No progress for so long means that the connection is gone. */
const STALL_MS = 30_000;
/** The server asks storage, and first removes what was never finished. */
const SERVER_TIMEOUT_MS = 20_000;
/** A path never gets a second file. */
const CACHE_CONTROL = 'max-age=31536000';

const clipPath = (packId: string, clipId: string, rest = ''): string =>
  `${packPath(packId)}/clips/${encodeURIComponent(clipId)}${rest}`;

const failure = (code: string) => new SvoyakRequestError(0, code);

/** By the first bytes, with the server's rule; throws what is not accepted. */
export async function clipTypeOf(file: Blob): Promise<ClipContentType> {
  const head = await file.slice(0, CLIP_HEAD_BYTES).arrayBuffer();
  const type = detectClipType(new Uint8Array(head));
  if (!type) throw failure('clipType');
  if (file.size > MAX_CLIP_BYTES) throw failure('clipTooBig');
  return type;
}

/** Done already when the server doesn't know the clip. */
export async function deleteClip(
  packId: string,
  clipId: string
): Promise<void> {
  try {
    await sendSvoyak('DELETE', clipPath(packId, clipId), {});
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

type Sending = {
  signal: AbortSignal;
  /** From 0 to 1. */
  onProgress: (part: number) => void;
};

/** `fetch` does not tell how much of a file has been sent. */
const sendFile = (
  url: string,
  file: Blob,
  type: ClipContentType,
  { signal, onProgress }: Sending
): Promise<void> =>
  new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    let timer: ReturnType<typeof setTimeout>;
    const stop = () => request.abort();
    const settle = (code: string | null) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      if (code) reject(failure(code));
      else resolve();
    };
    const waitForProgress = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        settle('uploadLost');
        stop();
      }, STALL_MS);
    };

    request.upload.onprogress = ({ loaded, total }) => {
      waitForProgress();
      if (total > 0) onProgress(loaded / total);
    };
    request.onload = () => {
      const isStored = request.status >= 200 && request.status < 300;
      settle(isStored ? null : 'unknown');
    };
    request.onerror = () => settle('uploadLost');
    request.onabort = () => settle(CANCELLED);
    signal.addEventListener('abort', stop);

    request.open('PUT', url);
    request.setRequestHeader('content-type', type);
    request.setRequestHeader('cache-control', CACHE_CONTROL);
    waitForProgress();
    request.send(file);
  });

/** Asks once more when no answer came: the server gives the same one again. */
const finish = async (packId: string, clipId: string): Promise<ClipView> => {
  const ask = () =>
    postSvoyak<ClipView>(
      clipPath(packId, clipId, '/ready'),
      {},
      undefined,
      SERVER_TIMEOUT_MS
    );
  try {
    return await ask().catch((error: unknown) => {
      if (error instanceof SvoyakRequestError && error.status === 0) {
        return ask();
      }
      throw error;
    });
  } catch (error) {
    // Refused and deleted, and only the first answer got lost
    throw isMissing(error) ? failure('clipMissing') : error;
  }
};

/** Rejects when the host cancels, whatever is still going on. */
const cancelled = (signal: AbortSignal): Promise<never> =>
  new Promise((_, reject) => {
    const stop = () => reject(failure(CANCELLED));
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });

/**
 * Checks the file, takes its place on the server, sends it to storage and has it
 * checked there. When something goes wrong after that, gives its place back.
 */
export async function uploadClip(
  packId: string,
  file: File,
  sending: Sending
): Promise<ClipView> {
  const stopIfCancelled = () => {
    if (sending.signal.aborted) throw failure(CANCELLED);
  };
  const contentType = await clipTypeOf(file);
  stopIfCancelled();
  const { clipId, uploadUrl } = await postSvoyak<ReservedClip>(
    `${packPath(packId)}/clips`,
    { name: cleanLine(file.name), bytes: file.size, contentType },
    undefined,
    SERVER_TIMEOUT_MS
  );
  try {
    stopIfCancelled();
    await sendFile(uploadUrl, file, contentType, sending);
    // The check may take long on a bad connection, and must not hold a cancel up
    return await Promise.race([
      finish(packId, clipId),
      cancelled(sending.signal),
    ]);
  } catch (error) {
    // When this fails too, the server removes an unfinished one at a later
    // upload, and a finished one shows in the list after a reload
    await deleteClip(packId, clipId).catch(() => undefined);
    throw error;
  }
}
