import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Redis } from 'ioredis';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';
import { Constants } from '@utils/constants/constants';

/** One shared Redis connection. Every key is prefixed with `ona:`. */
@Injectable()
export class RedisService
  extends Redis
  implements OnModuleInit, OnModuleDestroy
{
  private reportedDown = false;
  private closing = false;

  constructor(
    config: CustomConfigService,
    private readonly logger: LoggerService,
  ) {
    super(config.env.redis.url, {
      keyPrefix: 'ona:',
      // Fail straight away while disconnected instead of queueing: a sign-in
      // check that hangs is worse than one that answers "try again".
      enableOfflineQueue: false,
    });

    // ioredis keeps reconnecting, emitting an error or close each time; log the
    // outage once, and the recovery.
    const reportDown = (reason: string) => {
      if (this.reportedDown || this.closing) return;
      this.reportedDown = true;
      this.logger.warn(
        `Redis unavailable, reconnecting. ${reason}`,
        RedisService.name,
      );
    };
    this.on('error', (error: NodeJS.ErrnoException) =>
      // A refused connection has an empty message and only a code.
      reportDown(error.message || error.code || 'Connection failed.'),
    );
    this.on('close', () => reportDown('Connection closed.'));
    this.on('ready', () => {
      if (!this.reportedDown) return;
      this.reportedDown = false;
      this.logger.log('Redis reconnected.', RedisService.name);
    });
  }

  async onModuleInit() {
    if (this.status !== 'ready') {
      await new Promise<void>((resolve, reject) => {
        const onReady = () => {
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          this.off('ready', onReady);
          this.disconnect();
          reject(new Error('Could not connect to Redis.'));
        }, Constants.REDIS_CONNECT_TIMEOUT_MS);
        this.once('ready', onReady);
      });
    }
    this.logger.log('✅ Successfully connected to Redis.');
  }

  async onModuleDestroy() {
    this.closing = true;
    try {
      await this.quit();
    } catch {
      this.disconnect();
    }
  }
}
