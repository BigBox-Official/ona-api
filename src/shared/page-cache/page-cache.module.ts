import { Global, Module } from '@nestjs/common';
import { PageCacheService } from './page-cache.service';

@Global()
@Module({
  providers: [PageCacheService],
  exports: [PageCacheService],
})
export class PageCacheModule {}
