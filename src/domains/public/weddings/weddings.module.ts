import { Module } from '@nestjs/common';
import { WeddingPolicy } from './utils/wedding-policy.service';
import { WeddingSlugsService } from './utils/wedding-slugs.service';
import { WeddingsController } from './weddings.controller';
import { WeddingsService } from './weddings.service';

@Module({
  controllers: [WeddingsController],
  providers: [WeddingsService, WeddingSlugsService, WeddingPolicy],
  exports: [WeddingPolicy],
})
export class WeddingsModule {}
