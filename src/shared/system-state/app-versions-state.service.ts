import { Injectable } from '@nestjs/common';
import type { Platform } from '@prisma-generated/client';
import { DatabaseService } from '@shared/database/database.service';
import { TimeHelpers } from '@utils/functions/time-utils';

export interface PlatformVersions {
  latest: string;
  required: string;
  notes: string[];
}

const MEMORY_MS = TimeHelpers.secondsToMs(30);

/**
 * Each phone platform's latest and required build, for the version check on
 * every request. Held in memory for 30 seconds (a change is seen at once by
 * the instance that made it, and by the others within the half minute).
 */
@Injectable()
export class AppVersionsStateService {
  private cached: {
    versions: Map<Platform, PlatformVersions>;
    at: number;
  } | null = null;

  constructor(private readonly db: DatabaseService) {}

  async forPlatform(platform: Platform): Promise<PlatformVersions | null> {
    return (await this.all()).get(platform) ?? null;
  }

  invalidate(): void {
    this.cached = null;
  }

  private async all(): Promise<Map<Platform, PlatformVersions>> {
    if (this.cached && Date.now() - this.cached.at < MEMORY_MS) {
      return this.cached.versions;
    }
    const rows = await this.db.appVersion.findMany();
    const versions = new Map(
      rows.map((row) => [
        row.platform,
        { latest: row.latest, required: row.required, notes: row.notes },
      ]),
    );
    this.cached = { versions, at: Date.now() };
    return versions;
  }
}
