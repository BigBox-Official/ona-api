import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

/** The global scope switcher: one event, or all events when left out. */
export class DashboardFilterDto {
  @ApiPropertyOptional({
    description: 'An invitation ID. Leave out for all events.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Pick an event from this wedding.' })
  invitation?: string;
}
