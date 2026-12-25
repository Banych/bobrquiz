import type {
  IClipStorage,
  StoredClip,
} from '@domain/repositories/clip-storage';
import { CLIP_HEAD_BYTES } from '@domain/svoyak/clip';
import { SupabaseMediaStorage } from './supabase-media-storage';

/** Reads no more of the file than its type needs. */
const readHead = async (
  stream: ReadableStream<Uint8Array>
): Promise<Uint8Array> => {
  const head = new Uint8Array(CLIP_HEAD_BYTES);
  const reader = stream.getReader();
  let length = 0;
  while (length < head.length) {
    const { done, value } = await reader.read();
    if (done) break;
    const part = value.subarray(0, head.length - length);
    head.set(part, length);
    length += part.length;
  }
  return head.subarray(0, length);
};

/** Storage answers 400 or 404 for a missing file, always with this code. */
const isMissing = (error: { status?: number; statusCode?: string }): boolean =>
  error.status === 404 || error.statusCode === '404';

/** The `svoyak-clips` bucket. It has no storage policies: ADR-031. */
export class SupabaseClipStorage
  extends SupabaseMediaStorage
  implements IClipStorage
{
  constructor() {
    super('svoyak-clips');
  }

  async createUpload(path: string): Promise<string> {
    const { data, error } = await this.bucket().createSignedUploadUrl(path);
    if (error) {
      throw new Error(`Failed to create an upload address: ${error.message}`);
    }
    return data.signedUrl;
  }

  async inspect(path: string): Promise<StoredClip | null> {
    const info = await this.bucket().info(path);
    if (info.error) {
      if (isMissing(info.error)) return null;
      throw new Error(`Failed to read a clip: ${info.error.message}`);
    }
    const { size, contentType } = info.data;
    if (size === undefined || contentType === undefined) {
      throw new Error('Storage did not say the size and type of a clip');
    }
    // Stops the download after the head. Not by cancelling the stream: Next
    // copies a response without a signal, and that would wait for the copy
    const download = new AbortController();
    try {
      const file = await this.bucket()
        .download(path, {}, { signal: download.signal })
        .asStream();
      if (file.error) {
        throw new Error(`Failed to read a clip: ${file.error.message}`);
      }
      return { bytes: size, contentType, head: await readHead(file.data) };
    } finally {
      download.abort();
    }
  }
}
