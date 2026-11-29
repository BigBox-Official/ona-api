import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { WeddingRole } from '@prisma-generated/client';
import { WeddingDto } from '@prisma-generated/dto';
import { InvitationEntity } from '@domains/public/invitations/entities/invitation.entity';
import type { WeddingState } from '@ona-domain/wedding-dates';
import { Constants } from '@utils/constants/constants';

@ExposeSwagger()
export class WeddingEntity extends PickType(WeddingDto, [
  'id',
  'slug',
  'nameA',
  'nameB',
  'currency',
  'retention',
  'timezone',
  'createdAt',
]) {
  @ApiProperty({
    enum: WeddingRole,
    enumName: 'WeddingRole',
    description: 'Your role on this wedding',
  })
  role!: WeddingRole;

  @ApiProperty({
    description: `Suspended by ${Constants.APP_NAME}: read-only (writes get 403 WEDDING_SUSPENDED) and every guest link is a 404. Show a banner pointing to support.`,
  })
  @Transform(({ obj }: { obj: { suspendedAt?: Date | null } }) =>
    Boolean(obj.suspendedAt),
  )
  suspended!: boolean;
}

/** The switcher's line under the names, by role. */
@ExposeSwagger()
export class WeddingStatEntity {
  @ApiPropertyOptional({
    description: 'Owner, co-host, planner: parties who replied to any event',
  })
  replied?: number;

  @ApiPropertyOptional({
    description: 'Owner, co-host, planner: parties invited to any event',
  })
  invited?: number;

  @ApiPropertyOptional({ description: 'Contributor: parties they added' })
  added?: number;

  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    description: 'Contributor: how many they may add; null for no limit',
  })
  quota?: number | null;

  @ApiPropertyOptional({
    description:
      'True once the retention purge has deleted the guests: no replied/invited/added any more. Show "212 came" (came) for hosts, "Summary only" otherwise.',
  })
  purged?: boolean;

  @ApiPropertyOptional({
    description:
      'Purged, hosts only: people who came to the biggest event (from the stored summary)',
  })
  came?: number;
}

/** A contributor's "My guests" header (DESIGN §19.14). */
@ExposeSwagger()
export class MyGuestsEntity {
  @ApiProperty({ description: 'Parties you added (removed ones not counted)' })
  added!: number;

  @ApiProperty({ description: 'Of those, how many wait for the couple’s OK' })
  pendingApproval!: number;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: 'How many parties you may add; null for no limit',
  })
  quota!: number | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: 'Most plus-ones per guest; null for the app-wide limit (20)',
  })
  plusOneCap!: number | null;

  @ApiProperty({ description: 'Your guests wait for the couple’s OK' })
  requiresApproval!: boolean;
}

/** One wedding in the switcher (DESIGN §19.14). */
@ExposeSwagger()
export class WeddingListItemEntity extends WeddingEntity {
  @ApiProperty({
    type: 'string',
    format: 'date',
    nullable: true,
    description:
      'The earliest event still to come (for a contributor, of their events)',
  })
  nextEventDate!: string | null;

  @ApiProperty({ type: 'string', format: 'date', nullable: true })
  lastEventDate!: string | null;

  @ApiProperty({
    enum: ['upcoming', 'past'],
    description: 'Past from 7 days after the last event; never without dates',
  })
  state!: WeddingState;

  @ApiProperty({
    description:
      'True from the day after the last event until guest details are deleted, for the owner and co-hosts (who can make the keepsake): Home shows its card.',
  })
  keepsakeReady!: boolean;

  @ApiProperty({ description: 'Hidden from your list (only yours)' })
  hidden!: boolean;

  @ApiProperty({ type: () => WeddingStatEntity })
  @Type(() => WeddingStatEntity)
  stat!: WeddingStatEntity;
}

@ExposeSwagger()
export class WeddingDetailEntity extends WeddingEntity {
  @ApiProperty({
    enum: ['upcoming', 'past'],
    description:
      'Past from 7 days after the last event: read-only, every write gets 409 WEDDING_ENDED',
  })
  state!: WeddingState;

  @ApiProperty({
    type: 'string',
    format: 'date',
    nullable: true,
    description:
      'When guest details will be deleted: the last event plus the retention period. Null for Keep, while an event has no date, or once deleted. Home shows a banner in the last 30 days.',
  })
  purgeAt!: string | null;

  @ApiProperty({
    description:
      'True from the day after the last event until guest details are deleted, for the owner and co-hosts (who can make the keepsake). Never while an event has no date.',
  })
  keepsakeReady!: boolean;

  @ApiProperty({
    type: () => MyGuestsEntity,
    nullable: true,
    description:
      'Contributors only: your count and rules. Your events are `invitations` (only those you help with), the couple is nameA and nameB.',
  })
  @Type(() => MyGuestsEntity)
  myGuests!: MyGuestsEntity | null;

  @ApiProperty({ type: () => InvitationEntity, isArray: true })
  @Type(() => InvitationEntity)
  invitations!: InvitationEntity[];

  @ApiProperty({
    type: 'object',
    nullable: true,
    additionalProperties: true,
    description:
      'On a past wedding: { guestsDeletedOn (null until the retention purge), events[{ invitationId, label, partiesInvited, partiesAttending, partiesDeclined, peopleComing, adults, children }], topSongs[{ title, artist, requests }] }. Nothing personal. Live counts until the purge, stored after. Hosts see the whole wedding; a contributor only their own guests, and null after the purge. Null before the wedding is past.',
  })
  // Stored JSON, passed through whole.
  @Transform(
    ({ obj }: { obj: { guestSummary?: unknown } }) => obj.guestSummary ?? null,
  )
  guestSummary!: Record<string, unknown> | null;
}
