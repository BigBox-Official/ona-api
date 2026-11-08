import { Global, Module } from '@nestjs/common';
import { RedisThrottlerStorage } from './redis-throttler.storage';
import { RedisService } from './redis.service';
import { SessionDenylist } from './session-denylist.service';

@Global()
@Module({
  providers: [RedisService, SessionDenylist, RedisThrottlerStorage],
  exports: [RedisService, SessionDenylist, RedisThrottlerStorage],
})
export class RedisModule {}
