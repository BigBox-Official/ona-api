import { Module } from '@nestjs/common';
import { AdminKeepsakesController } from './admin-keepsakes.controller';
import { AdminKeepsakesService } from './admin-keepsakes.service';

@Module({
  controllers: [AdminKeepsakesController],
  providers: [AdminKeepsakesService],
})
export class AdminKeepsakesModule {}
