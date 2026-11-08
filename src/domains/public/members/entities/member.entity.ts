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

@ExposeSwagger()
export class MemberEntity {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: WEDDING_ROLES }) role!: string;
  @ApiProperty({ type: 'string', nullable: true }) name!: string | null;
  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'The number they were invited on',
  })
  phone!: string | null;
  @ApiProperty({ enum: ['invited', 'joined'] }) status!: 'invited' | 'joined';
  @ApiProperty({ type: 'string', format: 'date-time' }) invitedAt!: Date;
  @ApiProperty({ type: 'string', format: 'date-time', nullable: true })
  joinedAt!: Date | null;
  @ApiProperty({ description: 'The signed-in user' }) isYou!: boolean;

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

  @ApiProperty({ description: 'Single use. Re-sending makes a new one.' })
  inviteUrl!: string;

  @ApiProperty() message!: string;

  @ApiProperty({ description: 'wa.me with the message filled in' })
  whatsappUrl!: string;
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

/** What the invite link's landing page shows, before signing in. */
@ExposeSwagger()
export class HelperLandingEntity {
  @ApiProperty() nameA!: string;
  @ApiProperty() nameB!: string;
  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'What the couple called them',
  })
  name!: string | null;
  @ApiProperty({ enum: ['cohost', 'planner', 'contributor'] }) role!: string;
  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'Prefills the phone step',
  })
  phone!: string | null;
  @ApiProperty({ type: 'string', nullable: true }) invitedBy!: string | null;

  @ApiProperty({ type: () => LandingEventEntity, isArray: true })
  @Type(() => LandingEventEntity)
  events!: LandingEventEntity[];

  @ApiPropertyOptional({
    type: () => LandingRulesEntity,
    description: 'Contributors only',
  })
  @Type(() => LandingRulesEntity)
  rules?: LandingRulesEntity;
}
