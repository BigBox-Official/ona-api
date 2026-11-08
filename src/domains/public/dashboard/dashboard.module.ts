import { Module } from '@nestjs/common';
import { WeddingsModule } from '@domains/public/weddings/weddings.module';
import { DashboardController } from './dashboard.controller';
import { ListsService } from './services/lists.service';
import { SummaryService } from './services/summary.service';

@Module({
  imports: [WeddingsModule],
  controllers: [DashboardController],
  providers: [SummaryService, ListsService],
  exports: [ListsService],
})
export class DashboardModule {}
