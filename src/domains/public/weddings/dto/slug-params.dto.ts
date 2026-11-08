import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength } from 'class-validator';

export class SlugParamsDto {
  @ApiProperty({ example: 'tolu-marco' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @MaxLength(100, { message: 'Use a shorter link name.' })
  slug!: string;
}
