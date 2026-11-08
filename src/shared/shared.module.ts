import { Global, Module } from '@nestjs/common';
import { CustomConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { EmailModule } from './email/email.module';
import { JobsModule } from './jobs/jobs.module';
import { LiveEventsModule } from './live/live-events.module';
import { LoggerModule } from './logger/logger.module';
import { MessagingModule } from './messaging/messaging.module';
import { PushModule } from './push/push.module';
import { RedisModule } from './redis/redis.module';

@Global()
@Module({
  imports: [
    CustomConfigModule,
    DatabaseModule,
    EmailModule,
    JobsModule,
    LiveEventsModule,
    LoggerModule,
    MessagingModule,
    PushModule,
    RedisModule,
  ],
  exports: [
    CustomConfigModule,
    DatabaseModule,
    EmailModule,
    JobsModule,
    LiveEventsModule,
    LoggerModule,
    MessagingModule,
    PushModule,
    RedisModule,
  ],
})
export class SharedModule {}
