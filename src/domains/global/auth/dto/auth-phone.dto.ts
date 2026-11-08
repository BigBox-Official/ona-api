import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsOptional, Matches } from 'class-validator';
import { PhoneField } from '@common/decorators/validation/phone-field/phone-field.decorator';
import { OtpChannel } from '@prisma-generated/client';
import { DeviceDto } from './device.dto';

export const OTP_START_PURPOSES = ['signin', 'change-phone'] as const;
export type OtpStartPurpose = (typeof OTP_START_PURPOSES)[number];

export class AuthPhoneStartDto {
  @PhoneField()
  phone!: string;

  @ApiPropertyOptional({ enum: OtpChannel, default: OtpChannel.whatsapp })
  @IsOptional()
  @IsEnum(OtpChannel)
  channel?: OtpChannel;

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

  @ApiProperty({ enum: ['signin'] })
  @IsIn(['signin'])
  purpose!: 'signin';
}
