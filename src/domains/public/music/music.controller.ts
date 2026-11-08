import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { MusicTrackEntity } from './entities/music-track.entity';
import { MusicService } from './music.service';

@ApiTags('Music')
@Controller('music')
export class MusicController {
  constructor(private readonly music: MusicService) {}

  // Public: the wizard's music step comes before sign-in.
  @IsPublic()
  @Get()
  @ApiDoc({
    summary: 'List the music library',
    type: MusicTrackEntity,
    isArray: true,
  })
  list() {
    return this.music.list();
  }
}
