import { Module } from '@nestjs/common';
import { DashboardModule } from '@domains/public/dashboard/dashboard.module';
import { WeddingsModule } from '@domains/public/weddings/weddings.module';
import { ExportsController } from './exports.controller';
import { ExportsService } from './exports.service';

@Module({
  imports: [WeddingsModule, DashboardModule],
  controllers: [ExportsController],
  providers: [ExportsService],
  exports: [ExportsService],
})
export class ExportsModule {}
