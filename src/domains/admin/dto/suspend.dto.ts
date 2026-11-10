import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

/** Why, for the audit log and other admins. Never shown to the user or couple. */
export class SuspendDto {
  @ApiProperty({
    minLength: 10,
    maxLength: 500,
    example: 'Sending spam invitations to strangers',
  })
  @IsString()
  @MinLength(10, {
    message:
      'Say why in a sentence, so other admins know (10 characters or more).',
  })
  @MaxLength(500)
  reason!: string;
}
