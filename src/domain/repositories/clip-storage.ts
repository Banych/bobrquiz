export type StoredClip = {
  bytes: number;
  /** As the uploader declared it; storage serves the file with it. */
  contentType: string;
  /** The first bytes, `CLIP_HEAD_BYTES` at most. */
  head: Uint8Array;
};

/**
 * The `svoyak-clips` bucket. The browser sends a file to an address that the
 * server gave out; everything else goes through the server.
 */
export interface IClipStorage {
  /** An address for one file at this path. It cannot overwrite one. */
  createUpload(path: string): Promise<string>;
  /** Null when there is no file at this path. */
  inspect(path: string): Promise<StoredClip | null>;
  /** False when there was no file at this path. */
  remove(path: string): Promise<boolean>;
  /** Removes every file of a folder (ends with `/`). */
  removeFolder(folder: string): Promise<void>;
  getPublicUrl(path: string): string;
}
