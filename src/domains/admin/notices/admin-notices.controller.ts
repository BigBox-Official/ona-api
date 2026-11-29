import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminBaseController } from '../admin-base.controller';
import { AdminNoticesService } from './admin-notices.service';
import {
  CreateNoticeDto,
  NoticeFilterDto,
  UpdateNoticeDto,
} from './dto/notice.dto';
import { AdminNoticeEntity } from './entities/admin-notice.entity';

@Controller('notices')
export class AdminNoticesController extends AdminBaseController {
  constructor(private readonly notices: AdminNoticesService) {
    super();
  }

  @Get()
  @ApiDoc({
    summary: 'List notices, newest first',
    description:
      '`status` is worked out from `active`, `startsAt` and `endsAt`: `live`, `scheduled`, `off` or `ended`.',
    type: AdminNoticeEntity,
    isPaginated: true,
  })
  list(@Query() filter: NoticeFilterDto) {
    return this.notices.list(filter);
  }

  @Post()
  @ApiDoc({
    summary: 'Create a notice',
    description:
      'Plain text only. A link needs both `linkLabel` and `linkTo`. `snoozeHours` is needed for, and only for, `snooze`. `422` for anything else that does not fit; the message says what to fix.',
    status: 201,
    type: AdminNoticeEntity,
  })
  create(@CurrentUser() admin: AuthUser, @Body() dto: CreateNoticeDto) {
    return this.notices.create(admin, dto);
  }

  @Patch(':id')
  @ApiDoc({
    summary: 'Change a notice, switch it on or off, or show it again',
    description:
      'Fields left out stay as they are; null clears a link, `belowVersion`, `snoozeHours` or `endsAt`. `showAgain: true` adds one to `version` so people who put it away see it again (not for `never`). Switching on a notice that has ended is `409 NOTICE_ENDED`: move its end time first.',
    type: AdminNoticeEntity,
  })
  update(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateNoticeDto,
  ) {
    return this.notices.update(admin, id, dto);
  }

  @Delete(':id')
  @ApiDoc({
    summary: 'Delete a notice for good',
    description:
      'A hard delete; the audit log keeps who deleted it and its title.',
    status: 204,
  })
  delete(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notices.delete(admin, id);
  }
}
