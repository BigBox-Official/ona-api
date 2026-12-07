import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { WEDDING_ROLES } from '@ona-domain/permissions';

@ExposeSwagger()
export class ContributorRulesEntity {
  @ApiProperty({ type: 'number', nullable: true }) quota!: number | null;
  @ApiProperty({ type: 'string', isArray: true })
  allowedInvitationIds!: string[];
  @ApiProperty({ type: 'number', nullable: true }) plusOneCap!: number | null;
  @ApiProperty() requiresApproval!: boolean;
  @ApiProperty({ description: 'Parties they’ve added (on the list now)' })
  partiesAdded!: number;
  @ApiProperty({ description: 'Their guests waiting for your OK' })
  pendingApproval!: number;
}

/** The account that claimed an invite. For the owner and co-hosts only. */
@ExposeSwagger()
export class JoinedAsEntity {
  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'Null when the account has none, or Apple hides it',
  })
  email!: string | null;
  @ApiProperty({ type: 'string', nullable: true }) name!: string | null;
  @ApiProperty({ description: 'Apple "Hide My Email"' }) emailHidden!: boolean;
}

@ExposeSwagger()
export class MemberEntity {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: WEDDING_ROLES }) role!: string;
  @ApiProperty({ type: 'string', nullable: true }) name!: string | null;
  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'Where their invite is sent',
  })
  phone!: string | null;
  @ApiProperty({ enum: ['invited', 'joined'] }) status!: 'invited' | 'joined';
  @ApiProperty({ type: 'string', format: 'date-time' }) invitedAt!: Date;
  @ApiProperty({ type: 'string', format: 'date-time', nullable: true })
  joinedAt!: Date | null;
  @ApiProperty({ description: 'The signed-in user' }) isYou!: boolean;

  @ApiPropertyOptional({
    type: () => JoinedAsEntity,
    description:
      'Who joined, once they have. Only sent to the owner and co-hosts.',
  })
  @Type(() => JoinedAsEntity)
  joinedAs?: JoinedAsEntity;

  @ApiPropertyOptional({
    description:
      'Guests they added that are still on the list. Sent with `joinedAs`, for "Not them?".',
  })
  partiesAdded?: number;

  @ApiPropertyOptional({
    type: () => ContributorRulesEntity,
    description: 'Contributors only',
  })
  @Type(() => ContributorRulesEntity)
  contributor?: ContributorRulesEntity;
}

/** A new or re-sent invite, ready to send from the couple's own WhatsApp. */
@ExposeSwagger()
export class MemberInviteEntity {
  @ApiProperty({ type: () => MemberEntity })
  @Type(() => MemberEntity)
  member!: MemberEntity;

  @ApiProperty({
    description: 'Single use, 14 days. Re-sending makes a new one.',
  })
  inviteUrl!: string;

  @ApiProperty({
    example: 'KOLA-RIVER-48',
    description: 'To type into the app. Shown only here.',
  })
  code!: string;

  @ApiProperty() message!: string;

  @ApiProperty({ description: 'wa.me with the message filled in' })
  whatsappUrl!: string;
}

@ExposeSwagger()
export class ReinviteEntity extends MemberInviteEntity {
  @ApiProperty({
    type: 'string',
    isArray: true,
    description:
      'Guests taken off the list with the account (`guests: remove`). Restore them to undo.',
  })
  removedPartyIds!: string[];
}

@ExposeSwagger()
export class JoinedEntity {
  @ApiProperty() weddingId!: string;
  @ApiProperty({ enum: WEDDING_ROLES }) role!: string;
}

@ExposeSwagger()
export class LandingEventEntity {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'Traditional' }) label!: string;
  @ApiProperty({ type: 'string', format: 'date', nullable: true }) date!:
    string | null;
}

@ExposeSwagger()
export class LandingRulesEntity {
  @ApiProperty({ type: 'number', nullable: true }) quota!: number | null;
  @ApiProperty({ type: 'number', nullable: true }) plusOneCap!: number | null;
  @ApiProperty() requiresApproval!: boolean;
}

/**
 * What an invite shows before signing in. `used` and `expired` carry only the
 * couple, who invited and when: enough to ask for a new one. The host's number
 * is never included.
 */
@ExposeSwagger()
export class HelperLandingEntity {
  @ApiProperty({ enum: ['open', 'used', 'expired'] }) state!: string;
  @ApiProperty() nameA!: string;
  @ApiProperty() nameB!: string;
  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'The first name of whoever invited them',
  })
  invitedBy!: string | null;
  @ApiProperty({ type: 'string', format: 'date-time' }) invitedAt!: Date;

  @ApiPropertyOptional({
    type: 'string',
    format: 'date-time',
    description: 'When it was claimed (`used` only)',
  })
  usedAt?: Date;

  @ApiPropertyOptional({
    description: 'Join with this. Only from a code lookup.',
  })
  token?: string;

  @ApiPropertyOptional({
    type: 'string',
    nullable: true,
    description: 'What the couple called them (`open` only, as below)',
  })
  name?: string | null;
  @ApiPropertyOptional({ enum: ['cohost', 'planner', 'contributor'] })
  role?: string;
  @ApiPropertyOptional({
    type: 'string',
    nullable: true,
    example: '+234 802 ••• 0179',
  })
  sentToMasked?: string | null;

  @ApiPropertyOptional({ type: () => LandingEventEntity, isArray: true })
  @Type(() => LandingEventEntity)
  events?: LandingEventEntity[];

  @ApiPropertyOptional({
    type: () => LandingRulesEntity,
    description: 'Contributors only',
  })
  @Type(() => LandingRulesEntity)
  rules?: LandingRulesEntity;
}
