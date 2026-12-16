import { Module } from '@nestjs/common';
import { AdminSharedModule } from '../admin-shared.module';
import { AdminNudgesController } from './admin-nudges.controller';
import { AdminNudgesService } from './admin-nudges.service';

@Module({
  imports: [AdminSharedModule],
  controllers: [AdminNudgesController],
  providers: [AdminNudgesService],
})
export class AdminNudgesModule {}
