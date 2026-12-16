import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class NudgeFunnelQueryDto {
  @ApiPropertyOptional({
    default: 90,
    description: 'Count emails sent (or held back) in the last this many days.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Use a whole number of days.' })
  @Min(1, { message: 'Use between 1 and 365 days.' })
  @Max(365, { message: 'Use between 1 and 365 days.' })
  lastDays?: number;
}
