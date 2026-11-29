import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class SetMaintenanceDto {
  @ApiProperty({ description: 'Pause the apps and the web app.' })
  @IsBoolean()
  on!: boolean;

  @ApiPropertyOptional({
    maxLength: 160,
    description:
      'What people read on the maintenance screen. Left out, they see a plain default.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  message?: string;

  @ApiPropertyOptional({
    maxLength: 40,
    example: 'about 20 minutes',
    description: 'Free text, not a time.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  until?: string;
}
