import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma-generated/client';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';
import { Constants } from '@utils/constants/constants';

@Injectable()
export class DatabaseService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(
    config: CustomConfigService,
    private readonly logger: LoggerService,
  ) {
    super({
      adapter: new PrismaPg({ connectionString: config.env.database.url }),
    });
  }

  async onModuleInit() {
    for (let retriesLeft = Constants.DB_CONNECT_RETRIES; ; retriesLeft--) {
      try {
        // $connect() is lazy with a driver adapter, so only a query proves the
        // server is reachable.
        await this.$connect();
        await this.$queryRawUnsafe('SELECT 1');
        this.logger.log('✅ Successfully connected to the database.');
        return;
      } catch (error) {
        const reason = (error instanceof Error ? error.message : String(error))
          .replace(/\s+/g, ' ')
          .trim();

        if (retriesLeft === 0) {
          throw new Error(`Could not connect to the database: ${reason}`, {
            cause: error,
          });
        }

        this.logger.warn(
          `Database connection failed, retries left: ${retriesLeft}. ${reason}`,
          DatabaseService.name,
        );
        await this.wait(Constants.DB_CONNECT_RETRY_DELAY_MS);
      }
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  protected wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
