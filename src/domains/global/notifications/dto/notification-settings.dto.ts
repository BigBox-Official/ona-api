import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  ValidateIf,
} from 'class-validator';
import { TimeZoneField } from '@common/decorators/validation/event-fields';
import { LOCAL_TIME } from '@ona-domain/invitation-content';

export const NOTIFY_FREQUENCIES = [
  'every',
  'daily',
  'weekly',
  'milestones',
] as const;

const QUIET_MESSAGE = 'Use a 24-hour time, like 22:00.';

/** Fields left out stay as they are. Quiet hours need both ends, or null for none. */
export class UpdateNotificationSettingsDto {
  @ApiPropertyOptional({ enum: NOTIFY_FREQUENCIES })
  @IsOptional()
  @IsIn(NOTIFY_FREQUENCIES, {
    message:
      'Choose every reply, a daily digest, a weekly digest or milestones.',
  })
  frequency?: (typeof NOTIFY_FREQUENCIES)[number];

  @ApiPropertyOptional({
    description:
      'Guests waiting for your OK; for helpers, their guests approved',
  })
  @IsOptional()
  @IsBoolean()
  approvals?: boolean;

  @ApiPropertyOptional({ description: 'Guests added by helpers (hosts)' })
  @IsOptional()
  @IsBoolean()
  helpers?: boolean;

  @ApiPropertyOptional({ description: 'Reply-by and guest-data reminders' })
  @IsOptional()
  @IsBoolean()
  reminders?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  push?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  email?: boolean;

  @ApiPropertyOptional({ type: String, example: '22:00', nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Matches(LOCAL_TIME, { message: QUIET_MESSAGE })
  quietFrom?: string | null;

  @ApiPropertyOptional({ type: String, example: '07:00', nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Matches(LOCAL_TIME, { message: QUIET_MESSAGE })
  quietTo?: string | null;

  /** The device's zone: quiet hours and the digest follow it, across all weddings. */
  @TimeZoneField({ optional: true })
  timezone?: string;
}

export class PushTokenDto {
  @ApiProperty({ example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]' })
  @IsString()
  @Matches(/^Expo(nent)?PushToken\[[^\]\s]{10,200}\]$/, {
    message: 'Send the Expo push token from the app.',
  })
  token!: string;
}
