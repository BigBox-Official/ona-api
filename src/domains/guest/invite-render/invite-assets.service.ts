import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';

/** Built by `npm run build:invite` (Vite) from `invite/`. */
export const INVITE_BUILD_DIR = join(process.cwd(), 'build', 'invite');
export const INVITE_ASSET_PREFIX = '/api/assets/invite/';
const ENTRY = 'src/main.ts';

interface ManifestChunk {
  file: string;
  css?: string[];
}

/**
 * The invite page's CSS (inlined into every page) and script (one hashed file,
 * cached for a year). Read into memory at start-up.
 */
@Injectable()
export class InviteAssetsService implements OnModuleInit {
  css = '';
  script: string | null = null;
  private readonly files = new Map<string, Buffer>();

  constructor(
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
  ) {}

  onModuleInit(): void {
    const manifestPath = join(INVITE_BUILD_DIR, '.vite', 'manifest.json');
    if (!existsSync(manifestPath)) {
      const message = 'Invite bundle not built. Run `npm run build:invite`.';
      if (this.config.env.production) throw new Error(message);
      this.logger.warn(
        `${message} Guest pages render without it.`,
        InviteAssetsService.name,
      );
      return;
    }

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<
      string,
      ManifestChunk
    >;
    const entry = manifest[ENTRY];
    if (!entry) throw new Error(`Invite bundle has no ${ENTRY} entry.`);

    this.files.set(
      entry.file,
      readFileSync(join(INVITE_BUILD_DIR, entry.file)),
    );
    this.script = INVITE_ASSET_PREFIX + entry.file;
    this.css = (entry.css ?? [])
      .map((file) => readFileSync(join(INVITE_BUILD_DIR, file), 'utf8'))
      .join('\n');
  }

  /** A built file by name, or null. Only files from the manifest are served. */
  file(name: string): Buffer | null {
    return this.files.get(name) ?? null;
  }
}
