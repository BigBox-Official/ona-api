import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PhoneField } from '@common/decorators/validation/phone-field/phone-field.decorator';
import { AuthProvider } from '@prisma-generated/client';

export class ConnectIdentityParamsDto {
  @ApiProperty({ enum: AuthProvider, enumName: 'AuthProvider' })
  @IsEnum(AuthProvider)
  provider!: AuthProvider;
}

/** Send the field for the provider being connected. */
export class ConnectIdentityDto {
  @ApiPropertyOptional({ description: 'Apple' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(8192)
  identityToken?: string;

  @ApiPropertyOptional({ description: 'Google' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(8192)
  idToken?: string;

  @PhoneField({ optional: true })
  phone?: string;

  @ApiPropertyOptional({ description: 'Phone', example: '123456' })
  @ValidateIf((dto: ConnectIdentityDto) => dto.phone !== undefined)
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code.' })
  code?: string;
}
