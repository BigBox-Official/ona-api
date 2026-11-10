import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

/** The wedding switcher (DESIGN §19.14). */
export class ListWeddingsDto {
  /** Matches the couple's names, ignoring case and accents. */
  @ApiPropertyOptional({ example: 'tolu', maxLength: 100 })
  @IsOptional()
  @IsString({ message: 'Search by the couple’s names.' })
  @MaxLength(100, { message: 'Keep the search under 100 characters.' })
  search?: string;

  /** Hidden weddings are left out unless this is true. */
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean({ message: 'Use true or false.' })
  includeHidden?: boolean;
}
