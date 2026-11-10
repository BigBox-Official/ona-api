import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminBaseController } from '../admin-base.controller';
import { AdminMusicService } from './admin-music.service';
import {
  CreateMusicTrackDto,
  UpdateMusicTrackDto,
} from './dto/music-track.dto';
import { AdminMusicTrackEntity } from './entities/admin-music-track.entity';

@Controller('music')
export class AdminMusicController extends AdminBaseController {
  constructor(private readonly music: AdminMusicService) {
    super();
  }

  @Get()
  @ApiDoc({
    summary: 'The music library, inactive tracks included',
    type: AdminMusicTrackEntity,
    isArray: true,
  })
  list() {
    return this.music.list();
  }

  @Post()
  @ApiDoc({
    summary: 'Add a track',
    description:
      'Upload and transcode the files to the CDN first (Opus and AAC, ~96 kbps, plus a short sample); this stores their links.',
    status: 201,
    type: AdminMusicTrackEntity,
  })
  create(@CurrentUser() admin: AuthUser, @Body() dto: CreateMusicTrackDto) {
    return this.music.create(admin, dto);
  }

  @Patch(':id')
  @ApiDoc({
    summary: 'Change a track, or turn it off (`active: false`)',
    description:
      'Fields left out stay as they are. Published invitations keep the copy they were published with.',
    type: AdminMusicTrackEntity,
  })
  update(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMusicTrackDto,
  ) {
    return this.music.update(admin, id, dto);
  }

  @Delete(':id')
  @ApiDoc({
    summary: 'Delete a track no invitation uses',
    description: 'In use: `409 TRACK_IN_USE`; turn it off instead.',
    status: 204,
  })
  delete(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.music.delete(admin, id);
  }
}
