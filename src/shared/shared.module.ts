import { Global, Module } from '@nestjs/common';
import { CustomConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { EmailModule } from './email/email.module';
import { JobsModule } from './jobs/jobs.module';
import { RealtimeEventsModule } from './realtime/realtime-events.module';
import { LoggerModule } from './logger/logger.module';
import { MessagingModule } from './messaging/messaging.module';
import { PageCacheModule } from './page-cache/page-cache.module';
import { PaymentsModule } from './payments/payments.module';
import { PdfModule } from './pdf/pdf.module';
import { PushModule } from './push/push.module';
import { RedisModule } from './redis/redis.module';
import { StorageModule } from './storage/storage.module';
import { SystemStateModule } from './system-state/system-state.module';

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
    PaymentsModule,
    PdfModule,
    PushModule,
    RedisModule,
    StorageModule,
    SystemStateModule,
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
    PaymentsModule,
    PdfModule,
    PushModule,
    RedisModule,
    StorageModule,
    SystemStateModule,
  ],
})
export class SharedModule {}
