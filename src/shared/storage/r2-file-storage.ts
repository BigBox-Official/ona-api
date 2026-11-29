import {
  FILE_KEY,
  FileStorage,
  type DownloadOptions,
  type PutOptions,
} from './file-storage';
import { presignUrl, signHeaders, type SigV4Credentials } from './sigv4';
import { TimeHelpers } from '@utils/functions/time-utils';

export interface R2Settings extends SigV4Credentials {
  bucket: string;
  /** `https://<account id>.r2.cloudflarestorage.com` */
  endpoint: string;
}

/** R2 presigned links last 7 days at most. */
const MAX_LINK_SECONDS = TimeHelpers.daysToSeconds(7);
const REQUEST_TIMEOUT_MS = TimeHelpers.minuteToMs(1);

/**
 * Cloudflare R2 through its S3 API, path-style (`endpoint/bucket/key`), with
 * presigned GET links that carry the download's file name. The bucket stays
 * private; a link is the only way in. Keys are the flat ones the callers
 * make. As a backstop, add a 1-day lifecycle rule **with the prefix
 * `keepsake-pdf-`** (R2 > Settings > Object lifecycle rules): callers delete
 * what they store, and the rule catches a PDF a failed delete leaves behind.
 * Never a bucket-wide rule: cover photos (`keepsake-photo-…`) live until the
 * retention purge.
 */
export class R2FileStorage extends FileStorage {
  constructor(private readonly settings: R2Settings) {
    super();
  }

  async put(key: string, body: Buffer, options: PutOptions): Promise<void> {
    const url = this.url(key);
    const response = await this.send('PUT', url, {
      body,
      headers: { 'content-type': options.contentType },
    });
    if (!response.ok) throw new Error(`R2 put failed (${response.status}).`);
  }

  downloadUrl(key: string, { expiresAt, filename }: DownloadOptions) {
    const seconds = Math.ceil(
      TimeHelpers.msToSeconds(expiresAt.getTime() - Date.now()),
    );
    return Promise.resolve(
      presignUrl({
        method: 'GET',
        url: this.url(key),
        credentials: this.settings,
        expiresInSeconds: Math.min(Math.max(seconds, 1), MAX_LINK_SECONDS),
        query: {
          'response-content-disposition': `attachment; filename="${asciiName(filename)}"`,
          'response-cache-control': 'private, no-store',
        },
      }),
    );
  }

  async get(key: string): Promise<Buffer | null> {
    const response = await this.send('GET', this.url(key));
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`R2 get failed (${response.status}).`);
    return Buffer.from(await response.arrayBuffer());
  }

  async delete(key: string): Promise<void> {
    const response = await this.send('DELETE', this.url(key));
    // A file that isn't there is fine.
    if (!response.ok && response.status !== 404) {
      throw new Error(`R2 delete failed (${response.status}).`);
    }
  }

  private url(key: string): URL {
    if (!FILE_KEY.test(key)) throw new Error('Invalid file key.');
    return new URL(`${this.settings.endpoint}/${this.settings.bucket}/${key}`);
  }

  private send(
    method: string,
    url: URL,
    options: { body?: Buffer; headers?: Record<string, string> } = {},
  ) {
    const headers = signHeaders({
      method,
      url,
      credentials: this.settings,
      body: options.body,
      headers: options.headers,
    });
    return fetch(url, {
      method,
      headers,
      body: options.body ? new Uint8Array(options.body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  }
}

/** Header-safe: the names keepsakes use are already plain ASCII. */
const asciiName = (filename: string) => filename.replace(/[^\w.-]/g, '_');
