import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  SongRequestEntity,
  SongRequestField,
} from '@domains/guest/rsvp/entities/song-request.entity';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { MemberDto, PartyDto, PartyInvitationDto } from '@prisma-generated/dto';
import { DIETS, type Diet } from '@ona-domain/guest-book';
import { RSVP_STATUSES, type RsvpStatus } from '@ona-domain/status';

@ExposeSwagger()
export class PartyMemberEntity extends PickType(MemberDto, [
  'id',
  'position',
  'name',
  'type',
  'dietNote',
  'note',
]) {
  // Text in the database, so the list is named here for the generated SDKs.
  @ApiProperty({ enum: DIETS, enumName: 'Diet', isArray: true })
  diet!: Diet[];
}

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

  @ApiProperty({
    description:
      "The guest's personal link, ready to share. Clients never build guest URLs.",
    example: 'https://my-ona.link/i/tolu-marco/p/Ab3dE5gH7jK9mN2pQ4sT6vXy',
  })
  url!: string;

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

  @ApiProperty({ type: () => PartyMemberEntity, isArray: true })
  @Type(() => PartyMemberEntity)
  members!: PartyMemberEntity[];

  @ApiProperty({
    type: () => PartyRecordEntity,
    isArray: true,
    description: 'One per event the party is invited to',
  })
  @Type(() => PartyRecordEntity)
  invitations!: PartyRecordEntity[];
}
