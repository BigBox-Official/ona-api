import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminBaseController } from '../admin-base.controller';
import { AdminMaintenanceService } from './admin-maintenance.service';
import { SetMaintenanceDto } from './dto/set-maintenance.dto';
import { AdminMaintenanceEntity } from './entities/admin-maintenance.entity';

@Controller('maintenance')
export class AdminMaintenanceController extends AdminBaseController {
  constructor(private readonly maintenance: AdminMaintenanceService) {
    super();
  }

  @Get()
  @ApiDoc({
    summary: 'Is maintenance mode on?',
    type: AdminMaintenanceEntity,
  })
  get() {
    return this.maintenance.get();
  }

  @Put()
  @ApiDoc({
    summary: 'Switch maintenance mode on or off',
    description:
      'While on, everything the apps and the web app use answers `503 MAINTENANCE`, sign-in included. Admin, payment and store notifications, health checks, `GET /public/app-config` and the guest pages stay up; a guest sending a reply is told replies are paused. Replaces the setting: `message` and `until` left out are cleared. Takes effect on this instance at once and on the others within seconds. Audit-logged.',
    type: AdminMaintenanceEntity,
  })
  set(@CurrentUser() admin: AuthUser, @Body() dto: SetMaintenanceDto) {
    return this.maintenance.set(admin, dto);
  }
}
