import { Controller, Get, Query } from '@nestjs/common';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { AdminBaseController } from '../admin-base.controller';
import { AdminKeepsakesService } from './admin-keepsakes.service';
import { AdminKeepsakeFilterDto } from './dto/admin-keepsake-filter.dto';
import { AdminKeepsakeListItemEntity } from './entities/admin-keepsake-list.entity';

@Controller('keepsakes')
export class AdminKeepsakesController extends AdminBaseController {
  constructor(private readonly keepsakes: AdminKeepsakesService) {
    super();
  }

  @Get()
  @ApiDoc({
    summary: 'Keepsake jobs across the platform, newest first',
    description:
      'Filter by `status` (Home links failed ones here) or `weddingId`. Status, pages, size and dates only: files are never downloadable from admin.',
    type: AdminKeepsakeListItemEntity,
    isArray: true,
    isPaginated: true,
  })
  list(@Query() filter: AdminKeepsakeFilterDto) {
    return this.keepsakes.list(filter);
  }
}
