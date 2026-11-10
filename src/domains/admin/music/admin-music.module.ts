import { Module } from '@nestjs/common';
import { AdminSharedModule } from '../admin-shared.module';
import { AdminMusicController } from './admin-music.controller';
import { AdminMusicService } from './admin-music.service';

@Module({
  imports: [AdminSharedModule],
  controllers: [AdminMusicController],
  providers: [AdminMusicService],
})
export class AdminMusicModule {}
