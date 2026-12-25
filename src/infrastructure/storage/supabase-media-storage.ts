import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  IMediaStorage,
  StoredMediaFile,
} from '@domain/repositories/media-storage';

const LIST_LIMIT = 1000;

/** Supabase creates this marker for empty folders; it is not a user file. */
const FOLDER_PLACEHOLDER = '.emptyFolderPlaceholder';

/**
 * A bucket, `quiz-media` by default, through the service-role key. No storage
 * policy lets a user session write, so every upload and delete passes through
 * here after the app's owner check.
 *
 * A missing key fails the request loudly instead of falling back to anything
 * (unlike the realtime server client, which returns null).
 */
export class SupabaseMediaStorage implements IMediaStorage {
  private client: SupabaseClient | null = null;

  constructor(private readonly bucketName = 'quiz-media') {}

  private projectUrl(): string {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!url) {
      throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set');
    }
    return url.replace(/\/+$/, '');
  }

  protected bucket() {
    if (!this.client) {
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!serviceKey) {
        console.error(
          '[media storage] SUPABASE_SERVICE_ROLE_KEY is not set; uploads and deletes fail'
        );
        throw new Error(
          'Media storage is not configured (SUPABASE_SERVICE_ROLE_KEY missing)'
        );
      }
      this.client = createClient(this.projectUrl(), serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
    return this.client.storage.from(this.bucketName);
  }

  async upload(
    path: string,
    bytes: Uint8Array,
    contentType: string
  ): Promise<void> {
    const { error } = await this.bucket().upload(path, bytes, {
      contentType,
      cacheControl: '3600',
      upsert: false,
    });
    if (error) {
      throw new Error(`Failed to upload media: ${error.message}`);
    }
  }

  async remove(path: string): Promise<boolean> {
    const { data, error } = await this.bucket().remove([path]);
    if (error) {
      throw new Error(`Failed to delete media: ${error.message}`);
    }
    return data.length > 0;
  }

  async list(folder: string): Promise<StoredMediaFile[]> {
    const { data, error } = await this.bucket().list(
      folder.replace(/\/+$/, ''),
      { limit: LIST_LIMIT, sortBy: { column: 'created_at', order: 'desc' } }
    );
    if (error) {
      throw new Error(`Failed to list media: ${error.message}`);
    }
    return data
      .filter((entry) => entry.id !== null && entry.name !== FOLDER_PLACEHOLDER)
      .map((entry) => ({
        name: entry.name,
        size: Number(entry.metadata?.size ?? 0),
        createdAt: entry.created_at ?? '',
      }));
  }

  async removeFolder(folder: string): Promise<void> {
    // One list page holds far more than a host's cap; loop in case it doesn't.
    for (;;) {
      const files = await this.list(folder);
      if (files.length === 0) return;

      const { data, error } = await this.bucket().remove(
        files.map((file) => `${folder}${file.name}`)
      );
      if (error) {
        throw new Error(`Failed to delete media: ${error.message}`);
      }
      if (data.length === 0) {
        // Another delete may have emptied it meanwhile; only a folder that
        // still lists the same files is stuck.
        const left = await this.list(folder);
        const stuck = left.some((file) =>
          files.some((tried) => tried.name === file.name)
        );
        if (stuck) {
          throw new Error(`Failed to delete media: ${folder} did not empty`);
        }
      }
    }
  }

  getPublicUrl(path: string): string {
    return `${this.projectUrl()}/storage/v1/object/public/${this.bucketName}/${path}`;
  }
}
