import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { createObserveModule } from '@nestjs/observe';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { JwtAuthGuard } from '@common/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '@common/guards/roles/roles.guard';
import { observeOptions } from '@config/observe.config';
import { AdminModule } from '@domains/admin/admin.module';
import { GlobalModule } from '@domains/global/global.module';
import { GuestModule } from '@domains/guest/guest.module';
import { PublicModule } from '@domains/public/public.module';
import { CustomConfigModule } from '@shared/config/config.module';
import { CustomConfigService } from '@shared/config/config.service';
import { RedisThrottlerStorage } from '@shared/redis/redis-throttler.storage';
import { SharedModule } from '@shared/shared.module';
import { TimeHelpers } from '@utils/functions/time-utils';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    SharedModule,
    GlobalModule,
    PublicModule,
    GuestModule,
    AdminModule,
    ThrottlerModule.forRootAsync({
      inject: [RedisThrottlerStorage],
      useFactory: (storage: RedisThrottlerStorage) => ({
        throttlers: [{ ttl: TimeHelpers.minuteToMs(1), limit: 60 }],
        storage,
      }),
    }),
    ObserveModule.forRootAsync({
      imports: [CustomConfigModule],
      inject: [CustomConfigService],
      useFactory: (config: CustomConfigService) => observeOptions(config.env),
    }),
  ],
  // In order: rate limit first, then who you are, then what you may do. Every
  // route needs a signed-in user unless it opts out with @Public().
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
