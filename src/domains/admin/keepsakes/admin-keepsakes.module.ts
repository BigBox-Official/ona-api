import { Module } from '@nestjs/common';
import { AdminSharedModule } from '../admin-shared.module';
import { AdminKeepsakesController } from './admin-keepsakes.controller';
import { AdminKeepsakesService } from './admin-keepsakes.service';

@Module({
  imports: [AdminSharedModule],
  controllers: [AdminKeepsakesController],
  providers: [AdminKeepsakesService],
})
export class AdminKeepsakesModule {}
