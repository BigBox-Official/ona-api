import { Module } from '@nestjs/common';
import { WeddingsModule } from '@domains/public/weddings/weddings.module';
import { OpenLinksController } from './open-links.controller';
import { OpenLinksService } from './open-links.service';

@Module({
  imports: [WeddingsModule],
  controllers: [OpenLinksController],
  providers: [OpenLinksService],
})
export class OpenLinksModule {}
