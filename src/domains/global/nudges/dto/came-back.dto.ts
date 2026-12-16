import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';

export class CameBackDto {
  @ApiProperty({
    example: 'nudge-b1',
    description:
      'The `from` the web app or the app was opened with (every link in a nudge email carries `?from=nudge-{step}`). Anything else is accepted and ignored.',
  })
  @IsString({ message: 'Send the `from` the page was opened with.' })
  @MaxLength(60, { message: 'Send the `from` the page was opened with.' })
  from!: string;
}
