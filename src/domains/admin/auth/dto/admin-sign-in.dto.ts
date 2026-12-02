import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '../utils/password-rules';
import { Constants } from '@utils/constants/constants';

export class AdminSignInDto {
  @ApiProperty({
    description:
      'The account’s email (any case) or phone number (as typed; 0… is read as +234)',
    example: 'ife@onarsvp.com',
  })
  @IsString()
  @IsNotEmpty({ message: 'Enter your email or phone number.' })
  @MaxLength(254)
  identifier!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Enter your password.' })
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;

  @ApiPropertyOptional({ example: 'Chrome on macOS' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  deviceName?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: `A random UUID the portal keeps per browser. Signing in again replaces that browser’s ${Constants.APP_NAME} Admin session.`,
  })
  @IsOptional()
  @IsUUID('all', { message: 'Send the device ID as a UUID.' })
  deviceId?: string;
}

export class ChallengeDto {
  @ApiProperty({ description: 'From the previous sign-in step' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  challengeToken!: string;
}

export class NewPasswordDto {
  @ApiProperty({
    minLength: PASSWORD_MIN_LENGTH,
    description:
      'At least 12 characters, not a common password, without your name, email or phone number',
  })
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH, {
    message: `Use at most ${PASSWORD_MAX_LENGTH} characters.`,
  })
  newPassword!: string;
}

export class ChallengePasswordDto extends ChallengeDto {
  @ApiProperty({ minLength: PASSWORD_MIN_LENGTH })
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH, {
    message: `Use at most ${PASSWORD_MAX_LENGTH} characters.`,
  })
  newPassword!: string;
}

export class ChallengeCodeDto extends ChallengeDto {
  @ApiProperty({ example: '492039', description: 'From the authenticator app' })
  @IsString()
  @Matches(/^\s*\d{3}\s?\d{3}\s*$/, { message: 'Enter the 6-digit code.' })
  code!: string;
}

export class ChallengeRecoveryDto extends ChallengeDto {
  @ApiProperty({ example: 'K7QPM-4XWRT' })
  @IsString()
  @Length(10, 16, { message: 'Enter a recovery code, like K7QPM-4XWRT.' })
  recoveryCode!: string;
}

export class ChangePasswordDto extends NewPasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Enter your current password.' })
  @MaxLength(PASSWORD_MAX_LENGTH)
  currentPassword!: string;
}

export class PasswordCheckDto {
  @ApiProperty({ description: 'Your current password' })
  @IsString()
  @IsNotEmpty({ message: 'Enter your password.' })
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;
}

export class PasswordAndCodeDto extends PasswordCheckDto {
  @ApiProperty({ example: '492039' })
  @IsString()
  @Matches(/^\s*\d{3}\s?\d{3}\s*$/, { message: 'Enter the 6-digit code.' })
  code!: string;
}

export class CodeDto {
  @ApiProperty({ example: '492039' })
  @IsString()
  @Matches(/^\s*\d{3}\s?\d{3}\s*$/, { message: 'Enter the 6-digit code.' })
  code!: string;
}

export class AdminRefreshDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  refresh!: string;
}
