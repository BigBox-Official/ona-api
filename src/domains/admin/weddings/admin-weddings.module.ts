import { Module } from '@nestjs/common';
import { AdminSharedModule } from '../admin-shared.module';
import { AdminWeddingsController } from './admin-weddings.controller';
import { AdminWeddingsService } from './admin-weddings.service';

@Module({
  imports: [AdminSharedModule],
  controllers: [AdminWeddingsController],
  providers: [AdminWeddingsService],
})
export class AdminWeddingsModule {}
