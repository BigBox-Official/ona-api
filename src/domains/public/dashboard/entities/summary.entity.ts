import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

/** Parties per status on one event, for the meter. `awaiting` here excludes `opened`. */
@ExposeSwagger()
export class StatusCountsEntity {
  @ApiProperty() attending!: number;
  @ApiProperty() declined!: number;
  @ApiProperty({ description: 'Sent (or open link), not opened, not replied' })
  awaiting!: number;
  @ApiProperty() opened!: number;
  @ApiProperty() notSent!: number;
  @ApiProperty() needsApproval!: number;
}

@ExposeSwagger()
export class EventSummaryEntity {
  @ApiProperty() invitationId!: string;
  @ApiProperty() kind!: string;
  @ApiProperty({ type: 'string', nullable: true }) name!: string | null;
  @ApiProperty({ type: 'string', format: 'date', nullable: true }) date!:
    string | null;
  @ApiProperty({ type: 'string', format: 'date', nullable: true }) replyBy!:
    string | null;
  @ApiProperty({
    type: 'number',
    nullable: true,
    description:
      'Days left to the reply-by date where the event is; negative once it has passed',
  })
  daysToReplyBy!: number | null;
  @ApiProperty({
    type: 'number',
    nullable: true,
    description: 'Venue capacity',
  })
  capacity!: number | null;
  @ApiProperty({
    description: 'People coming (attendees), the headline number',
  })
  peopleComing!: number;
  @ApiProperty({
    description: 'Main guests plus plus-ones allowed, for parties not declined',
  })
  seatsInvited!: number;
  @ApiProperty() partiesInvited!: number;
  @ApiProperty({ description: 'Attending or declined' })
  partiesReplied!: number;
  @ApiProperty({ type: () => StatusCountsEntity })
  @Type(() => StatusCountsEntity)
  statuses!: StatusCountsEntity;
}

@ExposeSwagger()
export class ContributorProgressEntity {
  @ApiProperty() memberId!: string;
  @ApiProperty({ type: 'string', nullable: true }) name!: string | null;
  @ApiProperty({
    type: 'number',
    nullable: true,
    description: 'Null for no limit',
  })
  quota!: number | null;
  @ApiProperty({ description: 'Parties they’ve added' }) used!: number;
  @ApiProperty({ description: 'Their guests waiting for your OK' })
  pending!: number;
}

/** Each group opens a filtered guest list. */
@ExposeSwagger()
export class NeedsAttentionEntity {
  @ApiProperty({
    description:
      'Parties waiting for the couple’s OK (`status=needs-approval`)',
  })
  approvals!: number;
  @ApiProperty({
    description: 'Possible duplicates to review (GET /weddings/:id/duplicates)',
  })
  duplicates!: number;
  @ApiProperty({ description: '`status=opened`' })
  openedNotReplied!: number;
  @ApiProperty({ description: '`status=not-sent`' })
  notSent!: number;

  @ApiProperty({
    type: () => ContributorProgressEntity,
    isArray: true,
    description: 'Each joined helper’s guest limit and pending guests',
  })
  @Type(() => ContributorProgressEntity)
  contributors!: ContributorProgressEntity[];
}

@ExposeSwagger()
export class LatestReplyEntity {
  @ApiProperty() partyId!: string;
  @ApiProperty() partyName!: string;
  @ApiProperty() invitationId!: string;
  @ApiProperty({ enum: ['attending', 'declined'] }) response!: string;
  @ApiProperty({ description: 'People coming with this reply' })
  attending!: number;
  @ApiProperty({ description: 'A change to an earlier reply' })
  changed!: boolean;
  @ApiProperty({ type: 'string', format: 'date-time' }) at!: Date;
}

@ExposeSwagger()
export class SummaryEntity {
  @ApiProperty({
    type: () => EventSummaryEntity,
    isArray: true,
    description:
      'One card per event, or just the one picked. A single event’s tiles come from its card.',
  })
  @Type(() => EventSummaryEntity)
  events!: EventSummaryEntity[];

  @ApiProperty({ type: () => NeedsAttentionEntity })
  @Type(() => NeedsAttentionEntity)
  needsAttention!: NeedsAttentionEntity;

  @ApiProperty({ type: () => LatestReplyEntity, isArray: true })
  @Type(() => LatestReplyEntity)
  latestReplies!: LatestReplyEntity[];
}
