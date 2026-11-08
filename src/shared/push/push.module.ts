import { Global, Module } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';
import { ConsolePushProvider } from './console-push.provider';
import { ExpoPushProvider } from './expo-push.provider';
import { PushProvider } from './push.provider';

@Global()
@Module({
  providers: [
    {
      provide: PushProvider,
      inject: [CustomConfigService, LoggerService],
      useFactory: (config: CustomConfigService, logger: LoggerService) =>
        config.env.production
          ? new ExpoPushProvider(config)
          : new ConsolePushProvider(logger),
    },
  ],
  exports: [PushProvider],
})
export class PushModule {}
