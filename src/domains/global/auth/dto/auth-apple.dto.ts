import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { DeviceDto } from './device.dto';
import { SignInPurposeField, type SignInPurpose } from './sign-in-purpose';

export class AuthAppleDto extends DeviceDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(8192)
  identityToken!: string;

  /** Apple only shares the name on the first sign-in, through the client. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @SignInPurposeField()
  purpose?: SignInPurpose;
}
