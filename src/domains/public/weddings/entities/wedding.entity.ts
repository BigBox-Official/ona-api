import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { WeddingRole } from '@prisma-generated/client';
import { WeddingDto } from '@prisma-generated/dto';
import { InvitationEntity } from '@domains/public/invitations/entities/invitation.entity';

@ExposeSwagger()
export class WeddingEntity extends PickType(WeddingDto, [
  'id',
  'slug',
  'nameA',
  'nameB',
  'nameStyle',
  'emblem',
  'theme',
  'palette',
  'currency',
  'retention',
  'timezone',
  'createdAt',
]) {
  @ApiProperty({ type: 'string', nullable: true })
  musicTrackId!: string | null;

  @ApiProperty({
    enum: WeddingRole,
    enumName: 'WeddingRole',
    description: 'Your role on this wedding',
  })
  role!: WeddingRole;
}

@ExposeSwagger()
export class WeddingDetailEntity extends WeddingEntity {
  @ApiProperty({ type: () => InvitationEntity, isArray: true })
  @Type(() => InvitationEntity)
  invitations!: InvitationEntity[];

  @ApiProperty({
    type: 'object',
    nullable: true,
    additionalProperties: true,
    description:
      'After the retention purge: { guestsDeletedOn, events[{ invitationId, label, partiesInvited, partiesAttending, partiesDeclined, peopleComing, adults, children }], topSongs[{ title, artist, requests }] }. Nothing personal. Hosts only.',
  })
  // Stored JSON, passed through whole.
  @Transform(
    ({ obj }: { obj: { guestSummary?: unknown } }) => obj.guestSummary ?? null,
  )
  guestSummary!: Record<string, unknown> | null;
}
