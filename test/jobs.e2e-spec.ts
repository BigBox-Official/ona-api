import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JobsService } from '../src/shared/jobs/jobs.service';
import type { CustomConfigService } from '../src/shared/config/config.service';
import type { LoggerService } from '../src/shared/logger/logger.service';

const REDIS_URL = process.env.REDIS_URL as string;

/**
 * Every other test runs jobs inline, which skips BullMQ, so a job id BullMQ
 * refuses (it rejects `:`) only fails against the real queue. This one uses it.
 */
describe('Jobs on the real queue (e2e)', () => {
  const handled: Record<string, unknown>[] = [];
  const config = {
    env: { jobs: { mode: 'queue' }, redis: { url: REDIS_URL } },
  } as unknown as CustomConfigService;
  const logger = {
    warn: () => undefined,
    error: () => undefined,
  } as unknown as LoggerService;
  let jobs: JobsService;
  let redis: Redis;

  const clearQueue = async () => {
    const keys = await redis.keys('ona:bull:*');
    if (keys.length) await redis.del(...keys);
  };

  beforeAll(async () => {
    redis = new Redis(REDIS_URL);
    await clearQueue();
    jobs = new JobsService(config, logger);
    jobs.register('test:record', (data) => {
      handled.push(data);
      return Promise.resolve();
    });
    await jobs.onApplicationBootstrap();
  });

  afterAll(async () => {
    await jobs.onModuleDestroy();
    await clearQueue();
    redis.disconnect();
  });

  const waitFor = async (condition: () => boolean) => {
    for (let i = 0; i < 100 && !condition(); i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(condition()).toBe(true);
  };

  it('accepts a job id written with colons, like the keepsake one', async () => {
    await jobs.add('test:record', { n: 1 }, { jobId: 'keepsake:some-id' });
    await waitFor(() => handled.length === 1);
    expect(handled[0]).toEqual({ n: 1 });
  });

  it('treats the same id twice as one job', async () => {
    await jobs.add('test:record', { n: 2 }, { jobId: 'keepsake:twice' });
    await jobs.add('test:record', { n: 3 }, { jobId: 'keepsake:twice' });
    await waitFor(() => handled.some((d) => d.n === 2));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(handled.filter((d) => d.n === 2 || d.n === 3)).toEqual([{ n: 2 }]);
  });
});
