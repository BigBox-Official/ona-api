import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, Matches } from 'class-validator';
import { PhoneField } from '@common/decorators/validation/phone-field/phone-field.decorator';
import { OTP_CHANNELS, type OtpChannelName } from '@ona-domain/accounts';
import { DeviceDto } from './device.dto';
import {
  SIGN_IN_PURPOSES,
  SIGN_IN_PURPOSE_DESCRIPTION,
  type SignInPurpose,
} from './sign-in-purpose';

export const OTP_START_PURPOSES = [
  ...SIGN_IN_PURPOSES,
  'change-phone',
] as const;
export type OtpStartPurpose = (typeof OTP_START_PURPOSES)[number];

export class AuthPhoneStartDto {
  @PhoneField()
  phone!: string;

  @ApiPropertyOptional({ enum: OTP_CHANNELS, default: 'whatsapp' })
  @IsOptional()
  @IsIn(OTP_CHANNELS)
  channel?: OtpChannelName;

  @ApiProperty({ enum: OTP_START_PURPOSES })
  @IsIn(OTP_START_PURPOSES)
  purpose!: OtpStartPurpose;
}

export class AuthPhoneVerifyDto extends DeviceDto {
  @PhoneField()
  phone!: string;

  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code.' })
  code!: string;

  @ApiPropertyOptional({
    enum: SIGN_IN_PURPOSES,
    default: 'signin',
    description: SIGN_IN_PURPOSE_DESCRIPTION,
  })
  @IsOptional()
  @IsIn(SIGN_IN_PURPOSES)
  purpose?: SignInPurpose;
}
