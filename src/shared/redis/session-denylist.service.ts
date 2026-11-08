import { Injectable } from '@nestjs/common';
import { Constants } from '@utils/constants/constants';
import { redisUnavailable } from './redis-unavailable';
import { RedisService } from './redis.service';

const key = (sessionId: string) => `revoked-session:${sessionId}`;

/**
 * Signed-out sessions, so the auth guard needs no database lookup. An entry only
 * has to outlive the access tokens already issued for that session; refreshing a
 * revoked session is refused by the database.
 */
@Injectable()
export class SessionDenylist {
  constructor(private readonly redis: RedisService) {}

  async add(sessionIds: string[]): Promise<void> {
    if (!sessionIds.length) return;

    const ttl =
      Constants.ACCESS_TOKEN_TTL_SECONDS + Constants.DENYLIST_BUFFER_SECONDS;
    const pipeline = this.redis.pipeline();
    for (const id of sessionIds) pipeline.set(key(id), '1', 'EX', ttl);

    const results =
      (await this.unavailableOnError(() => pipeline.exec())) ?? [];
    if (results.some(([error]) => error)) throw redisUnavailable();
  }

  /** Fails closed: if Redis can't answer, nobody gets in. */
  async has(sessionId: string): Promise<boolean> {
    const found = await this.unavailableOnError(() =>
      this.redis.exists(key(sessionId)),
    );
    return found === 1;
  }

  private async unavailableOnError<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch {
      throw redisUnavailable();
    }
  }
}
