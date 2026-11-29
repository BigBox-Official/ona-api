import { Injectable } from '@nestjs/common';
import { DatabaseService } from '@shared/database/database.service';
import { LoggerService } from '@shared/logger/logger.service';
import { RedisService } from '@shared/redis/redis.service';
import { TimeHelpers } from '@utils/functions/time-utils';

export interface MaintenanceState {
  on: boolean;
  message: string | null;
  until: string | null;
}

const OFF: MaintenanceState = { on: false, message: null, until: null };

const KEY = 'maintenance:state';
/** Each instance rereads at least this often, so a change reaches all of them. */
const MEMORY_MS = TimeHelpers.secondsToMs(5);
const REDIS_SECONDS = 60;

/**
 * The maintenance switch, read on every request. The database row is the
 * source; memory (5 seconds) and Redis (a minute) only save the round trips.
 * Unlike the security checks, this fails open: if Redis can't answer it asks the
 * database, and a broken cache never takes the site down.
 */
@Injectable()
export class MaintenanceStateService {
  private cached: { state: MaintenanceState; at: number } | null = null;

  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly logger: LoggerService,
  ) {}

  async current(): Promise<MaintenanceState> {
    if (this.cached && Date.now() - this.cached.at < MEMORY_MS) {
      return this.cached.state;
    }

    const state = (await this.fromRedis()) ?? (await this.fromDatabase());
    this.cached = { state, at: Date.now() };
    return state;
  }

  /** After the row changes: this instance knows at once, the others within seconds. */
  async refresh(state: MaintenanceState): Promise<void> {
    this.cached = { state, at: Date.now() };
    try {
      await this.redis.del(KEY);
    } catch (error) {
      this.logger.warn(
        `Maintenance cache not cleared (it expires in a minute): ${error instanceof Error ? error.message : String(error)}`,
        MaintenanceStateService.name,
      );
    }
  }

  private async fromRedis(): Promise<MaintenanceState | null> {
    try {
      const raw = await this.redis.get(KEY);
      return raw ? (JSON.parse(raw) as MaintenanceState) : null;
    } catch {
      return null;
    }
  }

  private async fromDatabase(): Promise<MaintenanceState> {
    const row = await this.db.maintenance.findUnique({ where: { id: 1 } });
    const state = row
      ? { on: row.on, message: row.message, until: row.until }
      : OFF;
    try {
      await this.redis.set(KEY, JSON.stringify(state), 'EX', REDIS_SECONDS);
    } catch {
      // Memory still holds it for a few seconds.
    }
    return state;
  }
}
