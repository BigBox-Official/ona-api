import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiParam } from '@nestjs/swagger';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminBaseController } from '../admin-base.controller';
import { AdminAppVersionsService } from './admin-app-versions.service';
import { SetAppVersionDto } from './dto/set-app-version.dto';
import { AdminAppVersionEntity } from './entities/admin-app-version.entity';

@Controller('app-versions')
export class AdminAppVersionsController extends AdminBaseController {
  constructor(private readonly versions: AdminAppVersionsService) {
    super();
  }

  @Get()
  @ApiDoc({
    summary: 'The latest and required build of each phone app',
    description: 'Always `ios` then `android`; the web app has none.',
    type: AdminAppVersionEntity,
    isArray: true,
  })
  list() {
    return this.versions.list();
  }

  @Put(':platform')
  @ApiParam({ name: 'platform', enum: ['ios', 'android'] })
  @ApiDoc({
    summary: 'Set the latest and required build for a phone app',
    description:
      'Builds older than `required` are stopped on a required-update screen, and the API answers them `426 UPDATE_REQUIRED`. Replaces what was there. `422` if a version is not written x.y.z, `required` is newer than `latest`, or the notes are too long. Audit-logged.',
    type: AdminAppVersionEntity,
  })
  set(
    @CurrentUser() admin: AuthUser,
    @Param('platform') platform: string,
    @Body() dto: SetAppVersionDto,
  ) {
    return this.versions.set(admin, platform, dto);
  }
}
