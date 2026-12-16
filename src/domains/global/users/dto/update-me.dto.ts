import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { EmailField } from '@common/decorators/validation/email-field/email-field.decorator';
import { PhoneField } from '@common/decorators/validation/phone-field/phone-field.decorator';

/**
 * A new email needs the code sent to it: it's how the account signs in. The
 * phone number is only a contact, so it needs none.
 */
export class UpdateMeDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Add your name.' })
  @MaxLength(200)
  name?: string;

  @EmailField({ optional: true })
  email?: string;

  /** A contact, not a way to sign in. Null clears it. */
  @PhoneField({ optional: true, nullable: true })
  phone?: string | null;

  /**
   * "Tips and reminders about unfinished weddings": true turns off the emails
   * that bring people back to a wedding they stopped (never account or guest
   * emails).
   */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  nudgesOff?: boolean;

  /** Required with `email`: from POST /auth/email/start (change-email). */
  @ApiPropertyOptional({ example: '123456' })
  @ValidateIf((dto: UpdateMeDto) => dto.email !== undefined)
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code.' })
  code?: string;
}
