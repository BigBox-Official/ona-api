import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminBaseController } from '../admin-base.controller';
import { SuspendDto } from '../dto/suspend.dto';
import { AdminWeddingsService } from './admin-weddings.service';
import {
  AdminGuestFilterDto,
  AdminWeddingFilterDto,
} from './dto/admin-wedding-filter.dto';
import { AdminGuestEntity } from './entities/admin-guest.entity';
import {
  AdminWeddingDetailEntity,
  AdminWeddingEntity,
} from './entities/admin-wedding.entity';

@Controller('weddings')
export class AdminWeddingsController extends AdminBaseController {
  constructor(private readonly weddings: AdminWeddingsService) {
    super();
  }

  @Get()
  @ApiDoc({
    summary: 'Weddings, newest first',
    description:
      '`search` matches either name or the link name (any part, ignoring case), an old link name, or an exact wedding id.',
    type: AdminWeddingEntity,
    isArray: true,
    isPaginated: true,
  })
  list(@Query() filter: AdminWeddingFilterDto) {
    return this.weddings.list(filter);
  }

  @Get(':id')
  @ApiDoc({
    summary:
      'One wedding: hosts and helpers, events with reply counts, keepsakes',
    type: AdminWeddingDetailEntity,
  })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.weddings.detail(id);
  }

  @Get(':id/parties')
  @ApiDoc({
    summary: 'The guest list, with contacts and replies',
    description:
      'Newest first. `search` works like the couple’s (names, phone however typed, email). Every page is audit-logged. Personal link tokens are never included.',
    type: AdminGuestEntity,
    isArray: true,
    isPaginated: true,
  })
  guests(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() filter: AdminGuestFilterDto,
  ) {
    return this.weddings.guests(admin, id, filter);
  }

  @Post(':id/suspend')
  @ApiDoc({
    summary: 'Suspend a wedding',
    description:
      'Every guest link becomes a 404 and hosts get `403 WEDDING_SUSPENDED` on any change; they can still read and export. Sending it again updates the reason.',
    status: 200,
    type: AdminWeddingDetailEntity,
  })
  suspend(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SuspendDto,
  ) {
    return this.weddings.suspend(admin, id, dto.reason);
  }

  @Delete(':id/suspend')
  @ApiDoc({
    summary: 'Lift a wedding’s suspension',
    type: AdminWeddingDetailEntity,
  })
  unsuspend(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.weddings.unsuspend(admin, id);
  }
}
