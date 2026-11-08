import { Module } from '@nestjs/common';
import { WeddingsModule } from '@domains/public/weddings/weddings.module';
import { LiveController } from './live.controller';
import { LiveService } from './live.service';

@Module({
  imports: [WeddingsModule],
  controllers: [LiveController],
  providers: [LiveService],
})
export class LiveModule {}
