import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

/** Why, for the audit log and other admins. Never shown to the user or couple. */
export class SuspendDto {
  @ApiProperty({ minLength: 3, maxLength: 500, example: 'Spam invitations' })
  @IsString()
  @MinLength(3, { message: 'Say why, in a few words.' })
  @MaxLength(500)
  reason!: string;
}
