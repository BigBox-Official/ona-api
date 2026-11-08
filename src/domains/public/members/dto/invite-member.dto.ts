import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { GuestPhoneField } from '@common/decorators/validation/guest-phone/guest-phone.decorator';
import {
  AllowedEventsField,
  PlusOneCapField,
  QuotaField,
  RequiresApprovalField,
} from './member-rules';

export const INVITABLE_ROLES = ['cohost', 'planner', 'contributor'] as const;
export type InvitableRole = (typeof INVITABLE_ROLES)[number];
export const MEMBER_NAME_MAX = 80;

export class InviteMemberDto {
  @ApiProperty({ enum: INVITABLE_ROLES })
  @IsIn(INVITABLE_ROLES, { message: 'Choose co-host, planner or helper.' })
  role!: InvitableRole;

  @ApiProperty({ maxLength: MEMBER_NAME_MAX, example: 'Aunty Funmi' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Add their name.' })
  @IsNotEmpty({ message: 'Add their name.' })
  @MaxLength(MEMBER_NAME_MAX, {
    message: `Keep the name under ${MEMBER_NAME_MAX} characters.`,
  })
  displayName!: string;

  /** Where the invite goes, from your WhatsApp. A contributor joins with this number. */
  @GuestPhoneField()
  phone!: string;

  @QuotaField()
  quota?: number | null;

  @AllowedEventsField()
  allowedInvitationIds?: string[];

  @PlusOneCapField()
  plusOneCap?: number | null;

  @RequiresApprovalField()
  requiresApproval?: boolean;
}
