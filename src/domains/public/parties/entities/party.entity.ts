import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  SongRequestEntity,
  SongRequestField,
} from '@domains/guest/rsvp/entities/song-request.entity';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { MemberDto, PartyDto, PartyInvitationDto } from '@prisma-generated/dto';
import { RSVP_STATUSES, type RsvpStatus } from '@ona-domain/status';

@ExposeSwagger()
export class MemberEntity extends PickType(MemberDto, [
  'id',
  'position',
  'name',
  'type',
  'diet',
  'dietNote',
  'note',
]) {}

/** The party's record for one event. */
@ExposeSwagger()
export class PartyRecordEntity extends PickType(PartyInvitationDto, [
  'token',
  'response',
  'sentAt',
  'firstOpenedAt',
  'lastOpenedAt',
  'repliedAt',
  'message',
]) {
  @ApiProperty({ type: () => SongRequestEntity, nullable: true })
  @SongRequestField()
  song!: SongRequestEntity | null;

  @ApiProperty()
  invitationId!: string;

  @ApiProperty({ enum: RSVP_STATUSES })
  status!: RsvpStatus;

  @ApiProperty({ description: 'Members coming to this event' })
  attendingCount!: number;

  @ApiProperty({ type: 'string', isArray: true })
  attendeeIds!: string[];
}

@ExposeSwagger()
export class AddedByEntity {
  @ApiProperty()
  memberId!: string;

  @ApiProperty({ type: 'string', nullable: true })
  name!: string | null;
}

@ExposeSwagger()
export class PartyEntity extends PickType(PartyDto, [
  'id',
  'name',
  'phone',
  'email',
  'side',
  'allowance',
  'source',
  'approval',
  'createdAt',
  'updatedAt',
]) {
  @ApiProperty()
  weddingId!: string;

  @ApiProperty({
    type: 'string',
    nullable: true,
    description:
      'Same phone or email as this party. Never merged automatically.',
  })
  possibleDuplicateOfId!: string | null;

  @ApiProperty({ type: () => AddedByEntity, nullable: true })
  @Type(() => AddedByEntity)
  addedBy!: AddedByEntity | null;

  @ApiProperty({ type: () => MemberEntity, isArray: true })
  @Type(() => MemberEntity)
  members!: MemberEntity[];

  @ApiProperty({
    type: () => PartyRecordEntity,
    isArray: true,
    description: 'One per event the party is invited to',
  })
  @Type(() => PartyRecordEntity)
  invitations!: PartyRecordEntity[];
}
