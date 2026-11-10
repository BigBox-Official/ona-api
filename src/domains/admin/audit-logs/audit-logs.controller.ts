import { Controller, Get, Query } from '@nestjs/common';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { AdminBaseController } from '../admin-base.controller';
import { AuditLogsService } from './audit-logs.service';
import { AuditLogFilterDto } from './dto/audit-log-filter.dto';
import { AuditLogEntity } from './entities/audit-log.entity';

@Controller('audit-logs')
export class AuditLogsController extends AdminBaseController {
  constructor(private readonly auditLogs: AuditLogsService) {
    super();
  }

  @Get()
  @ApiDoc({
    summary: 'The audit log, newest first',
    description:
      'Exports, merges, retention purges, keepsakes, account exports, and everything admins do (`action=admin`, with `operation`). Filters combine.',
    type: AuditLogEntity,
    isArray: true,
    isPaginated: true,
  })
  list(@Query() filter: AuditLogFilterDto) {
    return this.auditLogs.list(filter);
  }
}
