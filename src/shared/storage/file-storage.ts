export interface PutOptions {
  contentType: string;
}

export interface DownloadOptions {
  /** When the link stops working. */
  expiresAt: Date;
  /** The name the browser saves it as. */
  filename: string;
}

/**
 * Where generated files live until they expire: today, keepsake PDFs. Keys are
 * flat (`[\w.-]+`) and unguessable. Callers delete what they put: nothing here
 * holds a file past the caller's own expiry.
 *
 * Today: `LocalFileStorage` (disk, development and tests). Planned: Cloudflare
 * R2 (S3 API, presigned GET URLs, a 1-day lifecycle rule as a backstop) or
 * Supabase Storage (signed URLs). Either is a new class here and a line in
 * `StorageModule`; callers don't change.
 */
export abstract class FileStorage {
  abstract put(key: string, body: Buffer, options: PutOptions): Promise<void>;

  /** A link anyone holding it can download from until `expiresAt`. */
  abstract downloadUrl(key: string, options: DownloadOptions): Promise<string>;

  /** Deleting a file that isn't there is fine. */
  abstract delete(key: string): Promise<void>;
}

export const FILE_KEY = /^[\w.-]{1,200}$/;
