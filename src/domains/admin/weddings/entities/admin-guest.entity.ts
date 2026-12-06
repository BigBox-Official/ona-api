import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import {
  MemberType,
  PartyApproval,
  PartySide,
  PartySource,
  RsvpResponse,
} from '@prisma-generated/client';
import { DIETS, type Diet } from '@ona-domain/guest-book';

@ExposeSwagger()
export class AdminGuestMemberEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: '0 is the main guest' })
  position!: number;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: MemberType, enumName: 'MemberType' })
  type!: MemberType;

  @ApiProperty({ enum: DIETS, enumName: 'Diet', isArray: true })
  diet!: Diet[];

  @ApiProperty({ type: 'string', nullable: true })
  dietNote!: string | null;

  @ApiProperty({ type: 'string', nullable: true })
  note!: string | null;
}

/** The party's record for one event. The personal link token is left out: it's a credential. */
@ExposeSwagger()
export class AdminGuestRecordEntity {
  @ApiProperty({ format: 'uuid' })
  invitationId!: string;

  @ApiProperty({ enum: RsvpResponse, enumName: 'RsvpResponse' })
  response!: RsvpResponse;

  @ApiProperty({ description: 'People coming to this event' })
  attending!: number;

  @ApiProperty()
  pendingApproval!: boolean;

  @ApiProperty({ type: Date, nullable: true })
  sentAt!: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  firstOpenedAt!: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  lastOpenedAt!: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  repliedAt!: Date | null;

  @ApiProperty({
    type: 'object',
    nullable: true,
    additionalProperties: true,
    description:
      '{ title?, artist?, artworkUrl?, isrc?, provider?, providerId?, rawText }',
  })
  @Transform(({ obj }: { obj: { song?: unknown } }) => obj.song ?? null)
  song!: Record<string, unknown> | null;

  @ApiProperty({ type: 'string', nullable: true })
  message!: string | null;

  @ApiProperty({
    type: 'string',
    format: 'uuid',
    nullable: true,
    description: 'The open link the reply came through',
  })
  sourceOpenLinkId!: string | null;
}

/** A party, with everything the couple entered and every reply. */
@ExposeSwagger()
export class AdminGuestEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: 'The greeting: "Mr & Mrs Adeyemi"' })
  name!: string;

  @ApiProperty({ type: 'string', nullable: true })
  phone!: string | null;

  @ApiProperty({ type: 'string', nullable: true })
  email!: string | null;

  @ApiProperty({ enum: PartySide, enumName: 'PartySide' })
  side!: PartySide;

  @ApiProperty({ description: 'Plus-ones allowed' })
  allowance!: number;

  @ApiProperty({ enum: PartySource, enumName: 'PartySource' })
  source!: PartySource;

  @ApiProperty({ enum: PartyApproval, enumName: 'PartyApproval' })
  approval!: PartyApproval;

  @ApiProperty({ type: 'string', format: 'uuid', nullable: true })
  addedByMemberId!: string | null;

  @ApiProperty({ type: 'string', format: 'uuid', nullable: true })
  possibleDuplicateOfId!: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ type: Date, nullable: true })
  deletedAt!: Date | null;

  @ApiProperty({ type: () => AdminGuestMemberEntity, isArray: true })
  @Type(() => AdminGuestMemberEntity)
  members!: AdminGuestMemberEntity[];

  @ApiProperty({ type: () => AdminGuestRecordEntity, isArray: true })
  @Type(() => AdminGuestRecordEntity)
  invitations!: AdminGuestRecordEntity[];
}
