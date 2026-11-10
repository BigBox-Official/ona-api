import { Controller, Get } from '@nestjs/common';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { AdminBaseController } from '../admin-base.controller';
import { PlatformStatsEntity } from './entities/platform-stats.entity';
import { StatsService } from './stats.service';

@Controller('stats')
export class StatsController extends AdminBaseController {
  constructor(private readonly stats: StatsService) {
    super();
  }

  @Get()
  @ApiDoc({
    summary: 'Platform totals for the admin home',
    type: PlatformStatsEntity,
  })
  get() {
    return this.stats.stats();
  }
}
