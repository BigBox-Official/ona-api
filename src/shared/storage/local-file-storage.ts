import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { CustomConfigService } from '@shared/config/config.service';
import {
  FILE_KEY,
  FileStorage,
  type DownloadOptions,
  type PutOptions,
} from './file-storage';
import { TimeHelpers } from '@utils/functions/time-utils';

export interface StoredFile {
  body: Buffer;
  contentType: string;
  filename: string;
}

interface Meta {
  contentType: string;
}

/**
 * Files on this machine's disk, served by `GET /api/v1/files/:key` with a
 * signed, expiring link (an HMAC of the key, expiry and filename). Fine for
 * development and one instance; production needs shared storage, so it
 * refuses to start with this (`StorageModule`).
 */
export class LocalFileStorage extends FileStorage {
  private readonly dir: string;

  constructor(private readonly config: CustomConfigService) {
    super();
    this.dir = resolve(config.env.storage.dir);
  }

  async put(key: string, body: Buffer, options: PutOptions): Promise<void> {
    const path = this.path(key);
    await mkdir(this.dir, { recursive: true });
    await writeFile(path, body);
    const meta: Meta = { contentType: options.contentType };
    await writeFile(`${path}.meta.json`, JSON.stringify(meta));
  }

  downloadUrl(key: string, { expiresAt, filename }: DownloadOptions) {
    this.path(key);
    const expires = Math.floor(TimeHelpers.msToSeconds(expiresAt.getTime()));
    const query = new URLSearchParams({
      expires: String(expires),
      filename,
      signature: this.sign(key, expires, filename),
    });
    return Promise.resolve(
      `${this.config.env.publicBaseUrl}/api/v1/files/${key}?${query}`,
    );
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.path(key));
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    const path = this.path(key);
    await rm(path, { force: true });
    await rm(`${path}.meta.json`, { force: true });
  }

  /**
   * The file behind a signed link, or null for a wrong signature, an expired
   * link or a missing file (all answered the same way).
   */
  async open(
    key: string,
    expires: string,
    filename: string,
    signature: string,
    now = new Date(),
  ): Promise<StoredFile | null> {
    if (!FILE_KEY.test(key) || !/^\d{1,12}$/.test(expires)) return null;
    const expected = Buffer.from(this.sign(key, Number(expires), filename));
    const given = Buffer.from(signature);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      return null;
    }
    if (TimeHelpers.secondsToMs(Number(expires)) <= now.getTime()) return null;
    try {
      const path = this.path(key);
      const meta = JSON.parse(
        await readFile(`${path}.meta.json`, 'utf8'),
      ) as Meta;
      return {
        body: await readFile(path),
        contentType: meta.contentType,
        filename,
      };
    } catch {
      return null;
    }
  }

  private path(key: string): string {
    if (!FILE_KEY.test(key)) throw new Error('Invalid file key.');
    return join(this.dir, key);
  }

  /** Its own label, so a file signature can never pass for anything else. */
  private sign(key: string, expires: number, filename: string): string {
    return createHmac('sha256', this.config.env.auth.jwtAccessSecret)
      .update(`ona-file\n${key}\n${expires}\n${filename}`)
      .digest('base64url');
  }
}
