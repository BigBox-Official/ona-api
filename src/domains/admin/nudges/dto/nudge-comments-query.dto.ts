import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { NUDGE_STAGES, type NudgeStage } from '@ona-domain/nudges';
import { AdminListDto } from '../../dto/admin-list.dto';

export class NudgeCommentsQueryDto extends AdminListDto {
  @ApiPropertyOptional({
    default: 90,
    description: 'Comments sent in the last this many days.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Use a whole number of days.' })
  @Min(1, { message: 'Use between 1 and 365 days.' })
  @Max(365, { message: 'Use between 1 and 365 days.' })
  lastDays?: number;

  @ApiPropertyOptional({ enum: NUDGE_STAGES, enumName: 'NudgeStage' })
  @IsOptional()
  @IsIn(NUDGE_STAGES, { message: 'Pick a, b, c or d.' })
  stage?: NudgeStage;
}
