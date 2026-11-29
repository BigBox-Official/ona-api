import { Module } from '@nestjs/common';
import { AdminSharedModule } from '../admin-shared.module';
import { AdminNoticesController } from './admin-notices.controller';
import { AdminNoticesService } from './admin-notices.service';

@Module({
  imports: [AdminSharedModule],
  controllers: [AdminNoticesController],
  providers: [AdminNoticesService],
})
export class AdminNoticesModule {}
