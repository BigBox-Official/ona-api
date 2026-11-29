import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { type Job, Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';
import { TimeHelpers } from '@utils/functions/time-utils';

export type JobHandler = (data: Record<string, unknown>) => Promise<void>;

export interface AddOptions {
  /** Milliseconds to wait before it runs (quiet hours). */
  delay?: number;
  /**
   * The same id twice is one job: a retried request enqueues nothing new.
   * Write it however reads well (`keepsake:{id}`); colons become dashes, since
   * BullMQ refuses them in a custom id.
   */
  jobId?: string;
}

const QUEUE = 'ona';
const ATTEMPTS = 5;

/**
 * Background work: sends, digests, reminders and purges. One BullMQ queue on
 * the Redis we already run, with named handlers that services register at
 * start-up. Jobs survive restarts and retry with backoff; schedules run once
 * across all instances. In `inline` mode (tests) a job runs straight away in
 * the caller and nothing is scheduled.
 */
@Injectable()
export class JobsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly handlers = new Map<string, JobHandler>();
  private readonly schedules = new Map<string, string>();
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private connection: Redis | null = null;
  private readonly inline: boolean;
  /** Inline mode: delayed jobs are kept here, not run (tests inspect them). */
  readonly delayed: {
    name: string;
    data: Record<string, unknown>;
    delay: number;
  }[] = [];

  constructor(
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
  ) {
    this.inline = config.env.jobs.mode === 'inline';
  }

  /** Called by services in their constructor or onModuleInit. */
  register(name: string, handler: JobHandler): void {
    this.handlers.set(name, handler);
  }

  /** A repeating job, by cron pattern in UTC. */
  schedule(name: string, pattern: string): void {
    this.schedules.set(name, pattern);
  }

  async add(
    name: string,
    data: Record<string, unknown> = {},
    options: AddOptions = {},
  ) {
    if (this.inline || !this.queue) {
      if (options.delay) {
        this.delayed.push({ name, data, delay: options.delay });
        return;
      }
      await this.run(name, data);
      return;
    }
    await this.queue.add(name, data, {
      delay: options.delay,
      jobId: options.jobId?.replaceAll(':', '-'),
      attempts: ATTEMPTS,
      backoff: { type: 'exponential', delay: TimeHelpers.secondsToMs(30) },
      removeOnComplete: { count: 1000 },
      removeOnFail: { count: 5000 },
    });
  }

  /** Runs a handler now, in this process. Tests use it for scheduled jobs. */
  async run(name: string, data: Record<string, unknown> = {}) {
    const handler = this.handlers.get(name);
    if (!handler) throw new Error(`No job handler named ${name}.`);
    await handler(data);
  }

  async onApplicationBootstrap() {
    if (this.inline) return;
    this.connection = new Redis(this.config.env.redis.url, {
      // BullMQ waits on blocking commands; it needs these unbounded.
      maxRetriesPerRequest: null,
    });
    const prefix = 'ona:bull';
    this.queue = new Queue(QUEUE, { connection: this.connection, prefix });
    this.worker = new Worker(QUEUE, (job: Job) => this.process(job), {
      connection: this.connection.duplicate({ maxRetriesPerRequest: null }),
      prefix,
      concurrency: 5,
    });
    this.worker.on('failed', (job, error) => {
      this.logger.warn(
        `Job ${job?.name ?? '?'} failed (attempt ${job?.attemptsMade ?? 0}): ${error.message}`,
        JobsService.name,
      );
    });
    for (const [name, pattern] of this.schedules) {
      await this.queue.upsertJobScheduler(
        name,
        { pattern, tz: 'UTC' },
        { name, data: {} },
      );
    }
  }

  private async process(job: Job) {
    await this.run(job.name, (job.data ?? {}) as Record<string, unknown>);
  }

  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => this.connection?.disconnect());
  }
}
