import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { EmailField } from '@common/decorators/validation/email-field/email-field.decorator';
import { DeviceDto } from './device.dto';
import {
  SIGN_IN_PURPOSES,
  SignInPurposeField,
  type SignInPurpose,
} from './sign-in-purpose';

export const EMAIL_START_PURPOSES = [
  ...SIGN_IN_PURPOSES,
  'change-email',
] as const;
export type EmailStartPurpose = (typeof EMAIL_START_PURPOSES)[number];

export class AuthEmailStartDto {
  @EmailField()
  email!: string;

  @ApiProperty({ enum: EMAIL_START_PURPOSES })
  @IsIn(EMAIL_START_PURPOSES)
  purpose!: EmailStartPurpose;
}

export class AuthEmailVerifyDto extends DeviceDto {
  @EmailField()
  email!: string;

  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code.' })
  code!: string;

  @ApiPropertyOptional({ description: 'Used if this creates the account.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @SignInPurposeField()
  purpose?: SignInPurpose;
}
