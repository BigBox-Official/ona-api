import { Module } from '@nestjs/common';
import { AuthModule } from '@domains/global/auth/auth.module';
import { AdminCredentialsService } from './auth/admin-credentials.service';
import { AdminAuditService } from './utils/admin-audit.service';

@Module({
  imports: [AuthModule],
  providers: [AdminAuditService, AdminCredentialsService],
  exports: [AdminAuditService, AdminCredentialsService],
})
export class AdminSharedModule {}
