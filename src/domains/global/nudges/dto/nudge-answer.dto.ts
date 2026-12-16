import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { NUDGE_ANSWERS } from '@ona-domain/nudges';

export class NudgeAnswerDto {
  @ApiProperty({
    description:
      'The `t` from the link in the email. It is single-purpose and signed.',
  })
  @IsString({ message: 'This link isn’t valid.' })
  @IsNotEmpty({ message: 'This link isn’t valid.' })
  @MaxLength(500, { message: 'This link isn’t valid.' })
  token!: string;

  @ApiProperty({ enum: NUDGE_ANSWERS, enumName: 'NudgeAnswer' })
  @IsIn(NUDGE_ANSWERS, {
    message: 'Choose one of the answers from the email.',
  })
  answer!: (typeof NUDGE_ANSWERS)[number];

  @ApiPropertyOptional({
    description: '"What was it?", for `confusing`. 500 characters at most.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Keep it to 500 characters.' })
  detail?: string;
}

/** The web app's stop page sends the token in a body; the mail app's own button posts to `?t=`. */
export class StopNudgesDto {
  @ApiPropertyOptional({
    description: 'The `t` from the link, when it isn’t in the query.',
  })
  token?: string;
}
