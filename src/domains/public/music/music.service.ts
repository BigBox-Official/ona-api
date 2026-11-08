import { Injectable } from '@nestjs/common';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import { MusicTrackEntity } from './entities/music-track.entity';

@Injectable()
export class MusicService {
  constructor(private readonly db: DatabaseService) {}

  async list() {
    const tracks = await this.db.musicTrack.findMany({
      where: { active: true },
      orderBy: [{ position: 'asc' }, { title: 'asc' }],
    });
    return sanitizeToClass(MusicTrackEntity, tracks);
  }
}
