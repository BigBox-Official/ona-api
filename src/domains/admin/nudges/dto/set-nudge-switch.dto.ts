import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class SetNudgeSwitchDto {
  @ApiProperty({
    description:
      'True lets the daily job send the "bring them back" emails; false stops every run at once.',
  })
  @IsBoolean({ message: 'Send true or false.' })
  on!: boolean;
}
