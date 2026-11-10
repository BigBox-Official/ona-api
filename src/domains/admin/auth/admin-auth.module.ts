import { Module } from '@nestjs/common';
import { AuthModule } from '@domains/global/auth/auth.module';
import { AdminSharedModule } from '../admin-shared.module';
import { AdminSecurityController } from './admin-security.controller';
import { AdminSecurityService } from './admin-security.service';
import { AdminSignInController } from './admin-sign-in.controller';
import { AdminSignInService } from './admin-sign-in.service';

@Module({
  imports: [AdminSharedModule, AuthModule],
  controllers: [AdminSignInController, AdminSecurityController],
  providers: [AdminSignInService, AdminSecurityService],
})
export class AdminAuthModule {}
