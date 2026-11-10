import { Injectable } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { TimeHelpers } from '@utils/functions/time-utils';

type ThrottlerStorageRecord = Awaited<
  ReturnType<ThrottlerStorage['increment']>
>;
import { redisUnavailable } from './redis-unavailable';
import { RedisService } from './redis.service';

// Atomic, so parallel requests across instances can't slip past the limit.
// Returns hits, ms until the window resets, blocked (0/1), ms until unblocked.
const INCREMENT = `
local blockTtl = redis.call('PTTL', KEYS[2])
if blockTtl > 0 then
  local hits = tonumber(redis.call('GET', KEYS[1]) or '0')
  return { hits, math.max(redis.call('PTTL', KEYS[1]), 0), 1, blockTtl }
end
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
if hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  return { hits, ttl, 1, tonumber(ARGV[3]) }
end
return { hits, ttl, 0, 0 }
`;

const toSeconds = (ms: number) => Math.ceil(TimeHelpers.msToSeconds(ms));

/** Rate limits shared by every API instance, instead of one count per process. */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(private readonly redis: RedisService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const base = `throttle:${throttlerName}:${key}`;
    let result: [number, number, number, number];
    try {
      result = (await this.redis.eval(
        INCREMENT,
        2,
        `${base}:hits`,
        `${base}:block`,
        ttl,
        limit,
        blockDuration,
      )) as typeof result;
    } catch {
      // Unlimited requests while Redis is down would defeat the OTP limits.
      throw redisUnavailable();
    }
    const [hits, timeToExpire, blocked, timeToBlockExpire] = result;

    return {
      totalHits: hits,
      timeToExpire: toSeconds(timeToExpire),
      isBlocked: blocked === 1,
      timeToBlockExpire: toSeconds(timeToBlockExpire),
    };
  }
}
