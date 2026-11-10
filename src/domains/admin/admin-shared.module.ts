import { Module } from '@nestjs/common';
import { AdminAuditService } from './utils/admin-audit.service';

/** What every admin feature module needs. */
@Module({
  providers: [AdminAuditService],
  exports: [AdminAuditService],
})
export class AdminSharedModule {}
