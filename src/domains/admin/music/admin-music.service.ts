import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma-generated/client';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminAuditService } from '../utils/admin-audit.service';
import type {
  CreateMusicTrackDto,
  UpdateMusicTrackDto,
} from './dto/music-track.dto';
import { AdminMusicTrackEntity } from './entities/admin-music-track.entity';

const WITH_USE = {
  _count: { select: { invitations: { where: { deletedAt: null } } } },
} satisfies Prisma.MusicTrackInclude;

type TrackWithUse = Prisma.MusicTrackGetPayload<{ include: typeof WITH_USE }>;

const toEntity = (track: TrackWithUse) =>
  sanitizeToClass(AdminMusicTrackEntity, {
    ...track,
    invitationCount: track._count.invitations,
  });

const trackNotFound = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: "We couldn't find that track.",
  });

/**
 * The music library (no uploads in v1): the files go to the CDN first, then
 * the track is added here with their links. `GET /music` lists active ones.
 */
@Injectable()
export class AdminMusicService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AdminAuditService,
  ) {}

  async list() {
    const tracks = await this.db.musicTrack.findMany({
      include: WITH_USE,
      orderBy: [{ position: 'asc' }, { title: 'asc' }],
    });
    return tracks.map(toEntity);
  }

  async create(admin: AuthUser, dto: CreateMusicTrackDto) {
    const track = await this.db.$transaction(async (tx) => {
      const created = await tx.musicTrack.create({
        data: dto,
        include: WITH_USE,
      });
      await this.audit.log(
        admin.id,
        'music.created',
        { trackId: created.id },
        { title: created.title },
        tx,
      );
      return created;
    });
    return toEntity(track);
  }

  /** Published invitations keep the copy they were published with. */
  async update(admin: AuthUser, trackId: string, dto: UpdateMusicTrackDto) {
    await this.find(trackId);
    const track = await this.db.$transaction(async (tx) => {
      const updated = await tx.musicTrack.update({
        where: { id: trackId },
        data: dto,
        include: WITH_USE,
      });
      await this.audit.log(
        admin.id,
        'music.updated',
        { trackId },
        { fields: Object.keys(dto) },
        tx,
      );
      return updated;
    });
    return toEntity(track);
  }

  /** Only a track no invitation uses: otherwise deactivate it (`active: false`). */
  async delete(admin: AuthUser, trackId: string) {
    const track = await this.find(trackId);
    if (track._count.invitations > 0) {
      throw new ConflictException({
        code: 'TRACK_IN_USE',
        message: `${track._count.invitations} invitations use this track. Turn it off instead, so no one else can pick it.`,
      });
    }
    await this.db.$transaction(async (tx) => {
      await tx.musicTrack.delete({ where: { id: trackId } });
      await this.audit.log(
        admin.id,
        'music.deleted',
        { trackId },
        { title: track.title },
        tx,
      );
    });
  }

  private async find(trackId: string) {
    const track = await this.db.musicTrack.findUnique({
      where: { id: trackId },
      include: WITH_USE,
    });
    if (!track) throw trackNotFound();
    return track;
  }
}
