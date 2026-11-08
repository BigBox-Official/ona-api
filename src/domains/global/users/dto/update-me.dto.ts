import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PhoneField } from '@common/decorators/validation/phone-field/phone-field.decorator';

/**
 * No email: it comes only from a verified Apple or Google sign-in. Emails are
 * unique, so an unverified one could claim someone else's address and lock them
 * out of signing up.
 */
export class UpdateMeDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Add your name.' })
  @MaxLength(200)
  name?: string;

  @PhoneField({ optional: true })
  phone?: string;

  /** Required with `phone`: from POST /auth/phone/start, purpose change-phone. */
  @ApiPropertyOptional({ example: '123456' })
  @ValidateIf((dto: UpdateMeDto) => dto.phone !== undefined)
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code.' })
  code?: string;
}
