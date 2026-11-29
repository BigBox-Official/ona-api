import { Global, Module } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { FileStorage } from './file-storage';
import { LocalFileStorage } from './local-file-storage';
import { R2FileStorage } from './r2-file-storage';

/**
 * Production won't start on local disk: several instances can't share it, and
 * a keepsake made on one couldn't be downloaded from another. R2 settings
 * switch to `R2FileStorage`.
 */
@Global()
@Module({
  providers: [
    {
      provide: FileStorage,
      inject: [CustomConfigService],
      useFactory: (config: CustomConfigService) => {
        const { r2 } = config.env.storage;
        if (r2) return new R2FileStorage(r2);
        if (config.env.production) {
          throw new Error(
            'No file storage provider is configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET before running in production.',
          );
        }
        return new LocalFileStorage(config);
      },
    },
  ],
  exports: [FileStorage],
})
export class StorageModule {}
