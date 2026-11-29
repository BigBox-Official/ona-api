import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { DeviceDto } from './device.dto';
import { SignInPurposeField, type SignInPurpose } from './sign-in-purpose';

export class AuthGoogleDto extends DeviceDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(8192)
  idToken!: string;

  @SignInPurposeField()
  purpose?: SignInPurpose;
}
