import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { Platform } from '@prisma-generated/client';

export class AppConfigQueryDto {
  @ApiProperty({ enum: Platform, enumName: 'Platform' })
  @IsEnum(Platform, { message: 'Choose ios, android or web.' })
  platform!: Platform;

  @ApiPropertyOptional({
    example: '1.3.2',
    description:
      'The build’s version (x.y.z). Ignored for `web`. A version that can’t be read gets no update prompt and no version-specific notices.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  version?: string;
}
