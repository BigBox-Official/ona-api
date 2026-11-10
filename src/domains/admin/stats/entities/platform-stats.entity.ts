import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

@ExposeSwagger()
export class UserStatsEntity {
  @ApiProperty({ description: 'Every account row, purged ones included' })
  total!: number;

  @ApiProperty()
  active!: number;

  @ApiProperty()
  suspended!: number;

  @ApiProperty({ description: 'In the 30-day grace period' })
  deleted!: number;

  @ApiProperty()
  purged!: number;

  @ApiProperty()
  admins!: number;

  @ApiProperty({
    description: 'Seen (signed in or refreshed) in the last 30 days',
  })
  seenLast30Days!: number;

  @ApiProperty()
  newLast7Days!: number;

  @ApiProperty()
  newLast30Days!: number;
}

@ExposeSwagger()
export class WeddingStatsEntity {
  @ApiProperty()
  total!: number;

  @ApiProperty()
  active!: number;

  @ApiProperty({ description: 'The owner deleted their account' })
  offline!: number;

  @ApiProperty()
  suspended!: number;

  @ApiProperty({ description: 'Guests deleted by the retention purge' })
  guestsDeleted!: number;

  @ApiProperty()
  newLast7Days!: number;

  @ApiProperty()
  newLast30Days!: number;
}

@ExposeSwagger()
export class InvitationStatsEntity {
  @ApiProperty({ description: 'Published, on active weddings' })
  live!: number;

  @ApiProperty()
  draft!: number;
}

@ExposeSwagger()
export class GuestStatsEntity {
  @ApiProperty({ description: 'Parties, not removed' })
  parties!: number;

  @ApiProperty({ description: 'Named people in those parties' })
  people!: number;

  @ApiProperty({ description: 'Party replies saying yes, across events' })
  attending!: number;

  @ApiProperty()
  declined!: number;

  @ApiProperty({
    description:
      'Replies in the last 7 days (their latest answer): attending + declined',
  })
  repliesLast7Days!: number;

  @ApiProperty({ description: 'Of those, coming' })
  attendingLast7Days!: number;

  @ApiProperty({ description: 'Of those, can’t come' })
  declinedLast7Days!: number;
}

@ExposeSwagger()
export class KeepsakeStatsEntity {
  @ApiProperty()
  last30Days!: number;

  @ApiProperty()
  failedLast30Days!: number;
}

/** The admin home: platform totals. */
@ExposeSwagger()
export class PlatformStatsEntity {
  @ApiProperty({ type: () => UserStatsEntity })
  @Type(() => UserStatsEntity)
  users!: UserStatsEntity;

  @ApiProperty({ type: () => WeddingStatsEntity })
  @Type(() => WeddingStatsEntity)
  weddings!: WeddingStatsEntity;

  @ApiProperty({ type: () => InvitationStatsEntity })
  @Type(() => InvitationStatsEntity)
  invitations!: InvitationStatsEntity;

  @ApiProperty({ type: () => GuestStatsEntity })
  @Type(() => GuestStatsEntity)
  guests!: GuestStatsEntity;

  @ApiProperty({ type: () => KeepsakeStatsEntity })
  @Type(() => KeepsakeStatsEntity)
  keepsakes!: KeepsakeStatsEntity;

  @ApiProperty({ description: 'When these were counted' })
  generatedAt!: Date;
}
