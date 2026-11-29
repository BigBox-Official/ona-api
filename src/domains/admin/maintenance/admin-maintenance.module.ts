import { Module } from '@nestjs/common';
import { AdminSharedModule } from '../admin-shared.module';
import { AdminMaintenanceController } from './admin-maintenance.controller';
import { AdminMaintenanceService } from './admin-maintenance.service';

@Module({
  imports: [AdminSharedModule],
  controllers: [AdminMaintenanceController],
  providers: [AdminMaintenanceService],
})
export class AdminMaintenanceModule {}
