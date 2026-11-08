import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { GuestPhoneField } from '@common/decorators/validation/guest-phone/guest-phone.decorator';
import {
  INVITABLE_ROLES,
  MEMBER_NAME_MAX,
  type InvitableRole,
} from './invite-member.dto';
import {
  AllowedEventsField,
  PlusOneCapField,
  QuotaField,
  RequiresApprovalField,
} from './member-rules';

/** Fields left out stay as they are. The phone can change until they join. */
export class UpdateMemberDto {
  @ApiPropertyOptional({ enum: INVITABLE_ROLES })
  @IsOptional()
  @IsIn(INVITABLE_ROLES, { message: 'Choose co-host, planner or helper.' })
  role?: InvitableRole;

  @ApiPropertyOptional({ maxLength: MEMBER_NAME_MAX })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString({ message: 'Add their name.' })
  @IsNotEmpty({ message: 'Add their name.' })
  @MaxLength(MEMBER_NAME_MAX, {
    message: `Keep the name under ${MEMBER_NAME_MAX} characters.`,
  })
  displayName?: string;

  @GuestPhoneField()
  phone?: string;

  @QuotaField()
  quota?: number | null;

  @AllowedEventsField()
  allowedInvitationIds?: string[];

  @PlusOneCapField()
  plusOneCap?: number | null;

  @RequiresApprovalField()
  requiresApproval?: boolean;
}
