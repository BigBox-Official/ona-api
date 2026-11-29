import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppVersionGuard } from '@common/guards/platform-state/app-version.guard';
import { MaintenanceGuard } from '@common/guards/platform-state/maintenance.guard';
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
  // In order: maintenance and the app version first (they answer before anything
  // else is looked at), then the rate limit, then who you are, then what you may do. Every
  // route needs a signed-in user unless it opts out with @Public().
  providers: [
    { provide: APP_GUARD, useClass: MaintenanceGuard },
    { provide: APP_GUARD, useClass: AppVersionGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
