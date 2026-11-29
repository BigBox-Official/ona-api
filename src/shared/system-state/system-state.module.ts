import { Module } from '@nestjs/common';
import { AppVersionsStateService } from './app-versions-state.service';
import { MaintenanceStateService } from './maintenance-state.service';

/** What every request checks first: maintenance mode and the app version. */
@Module({
  providers: [MaintenanceStateService, AppVersionsStateService],
  exports: [MaintenanceStateService, AppVersionsStateService],
})
export class SystemStateModule {}
