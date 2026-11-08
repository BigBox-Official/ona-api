import { Module } from '@nestjs/common';
import { NotificationsModule } from '@domains/global/notifications/notifications.module';
import { UsersModule } from '@domains/global/users/users.module';
import { ExportsModule } from '@domains/public/exports/exports.module';
import { MaintenanceService } from './maintenance.service';
import { RetentionService } from './retention.service';

@Module({
  imports: [UsersModule, NotificationsModule, ExportsModule],
  providers: [MaintenanceService, RetentionService],
})
export class MaintenanceModule {}
