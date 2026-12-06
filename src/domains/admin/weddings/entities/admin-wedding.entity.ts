import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import {
  InvitationAccess,
  InvitationState,
  KeepsakeStatus,
  Retention,
  WeddingRole,
} from '@prisma-generated/client';
import {
  INVITATION_KINDS,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import { WEDDING_STATUSES, type WeddingStatus } from '../admin-wedding-status';

@ExposeSwagger()
export class AdminWeddingOwnerEntity {
  @ApiProperty({ type: 'string', format: 'uuid', nullable: true })
  userId!: string | null;

  @ApiProperty({ type: 'string', nullable: true })
  name!: string | null;
}

/** One wedding in the admin list. */
@ExposeSwagger()
export class AdminWeddingEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty()
  nameA!: string;

  @ApiProperty()
  nameB!: string;

  @ApiProperty({
    enum: WEDDING_STATUSES,
    description:
      'suspended: by an admin (guest links are 404s, read-only for hosts). offline: the owner deleted their account with no co-host to take over. active: everything else.',
  })
  status!: WeddingStatus;

  @ApiProperty({ enum: ['upcoming', 'past'] })
  state!: 'upcoming' | 'past';

  @ApiProperty({ type: 'string', format: 'date', nullable: true })
  nextEventDate!: string | null;

  @ApiProperty({ type: 'string', format: 'date', nullable: true })
  lastEventDate!: string | null;

  @ApiProperty({ type: () => AdminWeddingOwnerEntity, nullable: true })
  @Type(() => AdminWeddingOwnerEntity)
  owner!: AdminWeddingOwnerEntity | null;

  @ApiProperty({ description: 'Invitations (events), not deleted' })
  invitationCount!: number;

  @ApiProperty({ description: 'Of those, published' })
  liveInvitationCount!: number;

  @ApiProperty({ description: 'Parties on the guest list, not removed' })
  partyCount!: number;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ type: Date, nullable: true })
  deletedAt!: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  suspendedAt!: Date | null;
}

@ExposeSwagger()
export class AdminWeddingMemberEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    type: 'string',
    format: 'uuid',
    nullable: true,
    description: 'Null until they join, and after they’re removed',
  })
  userId!: string | null;

  @ApiProperty({ enum: WeddingRole, enumName: 'WeddingRole' })
  role!: WeddingRole;

  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'What the couple called them, or the account name',
  })
  name!: string | null;

  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'The number they were invited on',
  })
  phone!: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  quota!: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  plusOneCap!: number | null;

  @ApiProperty()
  requiresApproval!: boolean;

  @ApiProperty({ type: 'string', format: 'uuid', isArray: true })
  allowedInvitationIds!: string[];

  @ApiProperty()
  invitedAt!: Date;

  @ApiProperty({ type: Date, nullable: true })
  joinedAt!: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  removedAt!: Date | null;
}

@ExposeSwagger()
export class AdminReplyCountsEntity {
  @ApiProperty({ description: 'Parties invited' })
  invited!: number;

  @ApiProperty()
  attending!: number;

  @ApiProperty()
  declined!: number;

  @ApiProperty({ description: 'No reply yet' })
  awaiting!: number;
}

@ExposeSwagger()
export class AdminInvitationEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty({ enum: INVITATION_KINDS, enumName: 'InvitationKind' })
  kind!: InvitationKind;

  @ApiProperty({ type: 'string', nullable: true })
  name!: string | null;

  @ApiProperty({ type: 'string', format: 'date', nullable: true })
  date!: string | null;

  @ApiProperty()
  noDateYet!: boolean;

  @ApiProperty()
  timezone!: string;

  @ApiProperty()
  position!: number;

  @ApiProperty({ enum: InvitationState, enumName: 'InvitationState' })
  state!: InvitationState;

  @ApiProperty({ enum: InvitationAccess, enumName: 'InvitationAccess' })
  access!: InvitationAccess;

  @ApiProperty({ type: 'string', nullable: true })
  accessCode!: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  capacity!: number | null;

  @ApiProperty({ type: Date, nullable: true })
  publishedAt!: Date | null;

  @ApiProperty({
    description:
      'From the day after its date, where it happens: guests see the thank-you page and replies are closed. Show Live, Draft or Ended.',
  })
  ended!: boolean;

  @ApiProperty({
    description:
      'The open link. It works only while the invitation is live and the wedding active.',
  })
  url!: string;

  @ApiProperty({ type: () => AdminReplyCountsEntity })
  @Type(() => AdminReplyCountsEntity)
  replies!: AdminReplyCountsEntity;
}

@ExposeSwagger()
export class AdminKeepsakeEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: KeepsakeStatus, enumName: 'KeepsakeStatus' })
  status!: KeepsakeStatus;

  @ApiProperty({ format: 'uuid' })
  requestedByUserId!: string;

  @ApiProperty({ type: 'integer', nullable: true })
  pages!: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  bytes!: number | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ type: Date, nullable: true })
  completedAt!: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  expiresAt!: Date | null;
}

@ExposeSwagger()
export class AdminWeddingCountsEntity {
  @ApiProperty({ description: 'Parties on the guest list, not removed' })
  parties!: number;

  @ApiProperty({ description: 'Removed, still in the 30-day Undo window' })
  removedParties!: number;

  @ApiProperty({ description: 'Named people across all parties' })
  people!: number;

  @ApiProperty({ description: 'Open links, main ones included' })
  openLinks!: number;
}

@ExposeSwagger()
export class AdminWeddingDetailEntity extends AdminWeddingEntity {
  @ApiProperty()
  currency!: string;

  @ApiProperty({ enum: Retention, enumName: 'Retention' })
  retention!: Retention;

  @ApiProperty()
  timezone!: string;

  @ApiProperty()
  updatedAt!: Date;

  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'Why it was suspended. For admins only.',
  })
  suspendedReason!: string | null;

  @ApiProperty({
    type: 'string',
    format: 'date',
    nullable: true,
    description:
      'When the retention purge deletes the guests. Null for Keep, an undated event, or once done.',
  })
  purgeAt!: string | null;

  @ApiProperty({
    type: 'object',
    nullable: true,
    additionalProperties: true,
    description: 'Left by the retention purge: counts per event and top songs',
  })
  @Transform(
    ({ obj }: { obj: { guestSummary?: unknown } }) => obj.guestSummary ?? null,
  )
  guestSummary!: Record<string, unknown> | null;

  @ApiProperty({ type: 'string', isArray: true, description: 'Old link names' })
  previousSlugs!: string[];

  @ApiProperty({ type: () => AdminWeddingCountsEntity })
  @Type(() => AdminWeddingCountsEntity)
  counts!: AdminWeddingCountsEntity;

  @ApiProperty({ type: () => AdminWeddingMemberEntity, isArray: true })
  @Type(() => AdminWeddingMemberEntity)
  members!: AdminWeddingMemberEntity[];

  @ApiProperty({
    type: () => AdminInvitationEntity,
    isArray: true,
    description: 'In the couple’s order',
  })
  @Type(() => AdminInvitationEntity)
  invitations!: AdminInvitationEntity[];

  @ApiProperty({
    type: () => AdminKeepsakeEntity,
    isArray: true,
    description: 'The 10 most recent',
  })
  @Type(() => AdminKeepsakeEntity)
  keepsakes!: AdminKeepsakeEntity[];
}
