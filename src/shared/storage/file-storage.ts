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
 * `R2FileStorage` (Cloudflare R2, presigned GET links) when the `R2_*`
 * settings are set, required in production; otherwise `LocalFileStorage`
 * (disk, development and tests). A new provider is a class here and a line in
 * `StorageModule`; callers don't change.
 */
export abstract class FileStorage {
  abstract put(key: string, body: Buffer, options: PutOptions): Promise<void>;

  /** A link anyone holding it can download from until `expiresAt`. */
  abstract downloadUrl(key: string, options: DownloadOptions): Promise<string>;

  /** The file's bytes, or null when it isn't there. */
  abstract get(key: string): Promise<Buffer | null>;

  /** Deleting a file that isn't there is fine. */
  abstract delete(key: string): Promise<void>;
}

export const FILE_KEY = /^[\w.-]{1,200}$/;
