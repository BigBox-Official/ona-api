import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { VERSION_PATTERN } from '@ona-domain/app-version';

const VERSION_MESSAGE = 'Write the version as numbers like 1.3.2.';

export class SetAppVersionDto {
  @ApiProperty({
    example: '1.4.0',
    description: 'The newest build in the store (x.y.z).',
  })
  @IsString()
  @Matches(VERSION_PATTERN, { message: VERSION_MESSAGE })
  latest!: string;

  @ApiProperty({
    example: '1.2.0',
    description:
      'The oldest build that still works (x.y.z). Older builds are stopped on a required-update screen. Not newer than `latest`.',
  })
  @IsString()
  @Matches(VERSION_PATTERN, { message: VERSION_MESSAGE })
  required!: string;

  @ApiProperty({
    type: [String],
    maxItems: 5,
    description: 'What is new, up to 5 lines of up to 80 characters.',
  })
  @IsArray()
  @ArrayMaxSize(5, { message: 'Keep it to 5 lines of notes.' })
  @IsString({ each: true })
  @MaxLength(80, {
    each: true,
    message: 'Keep each line of notes to 80 characters.',
  })
  notes!: string[];
}
