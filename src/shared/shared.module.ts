import { Global, Module } from '@nestjs/common';
import { CustomConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { EmailModule } from './email/email.module';
import { JobsModule } from './jobs/jobs.module';
import { RealtimeEventsModule } from './realtime/realtime-events.module';
import { LoggerModule } from './logger/logger.module';
import { MessagingModule } from './messaging/messaging.module';
import { PageCacheModule } from './page-cache/page-cache.module';
import { PdfModule } from './pdf/pdf.module';
import { PushModule } from './push/push.module';
import { RedisModule } from './redis/redis.module';
import { StorageModule } from './storage/storage.module';

@Global()
@Module({
  imports: [
    CustomConfigModule,
    DatabaseModule,
    EmailModule,
    JobsModule,
    RealtimeEventsModule,
    LoggerModule,
    MessagingModule,
    PageCacheModule,
    PdfModule,
    PushModule,
    RedisModule,
    StorageModule,
  ],
  exports: [
    CustomConfigModule,
    DatabaseModule,
    EmailModule,
    JobsModule,
    RealtimeEventsModule,
    LoggerModule,
    MessagingModule,
    PageCacheModule,
    PdfModule,
    PushModule,
    RedisModule,
    StorageModule,
  ],
})
export class SharedModule {}
