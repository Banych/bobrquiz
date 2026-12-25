import type {
  IClipStorage,
  StoredClip,
} from '@domain/repositories/clip-storage';

/** Behaves like the bucket: files appear at a path when a test puts them. */
export class InMemoryClipStorage implements IClipStorage {
  files = new Map<string, StoredClip>();
  /** Paths that got an address, in order. */
  addresses: string[] = [];
  /** Makes every removal fail. */
  isDown = false;

  async createUpload(path: string) {
    this.addresses.push(path);
    return `https://storage.test/upload/${path}`;
  }

  async inspect(path: string) {
    return this.files.get(path) ?? null;
  }

  async remove(path: string) {
    if (this.isDown) throw new Error('storage is down');
    return this.files.delete(path);
  }

  async removeFolder(folder: string) {
    for (const path of [...this.files.keys()]) {
      if (path.startsWith(folder)) await this.remove(path);
    }
  }

  getPublicUrl(path: string) {
    return `https://storage.test/public/${path}`;
  }
}
