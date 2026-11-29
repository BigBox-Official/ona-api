import { Module } from '@nestjs/common';
import { AdminSharedModule } from '../admin-shared.module';
import { AdminAppVersionsController } from './admin-app-versions.controller';
import { AdminAppVersionsService } from './admin-app-versions.service';

@Module({
  imports: [AdminSharedModule],
  controllers: [AdminAppVersionsController],
  providers: [AdminAppVersionsService],
})
export class AdminAppVersionsModule {}
