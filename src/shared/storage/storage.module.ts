import { Global, Module } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { FileStorage } from './file-storage';
import { LocalFileStorage } from './local-file-storage';

/**
 * Production won't start on local disk: several instances can't share it, and
 * a keepsake made on one couldn't be downloaded from another. Add the R2 or
 * Supabase class first.
 */
@Global()
@Module({
  providers: [
    {
      provide: FileStorage,
      inject: [CustomConfigService],
      useFactory: (config: CustomConfigService) => {
        if (config.env.production) {
          throw new Error(
            'No file storage provider is configured. Add Cloudflare R2 or Supabase Storage before running in production.',
          );
        }
        return new LocalFileStorage(config);
      },
    },
  ],
  exports: [FileStorage],
})
export class StorageModule {}
