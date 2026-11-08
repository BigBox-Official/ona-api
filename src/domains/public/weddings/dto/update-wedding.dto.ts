import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';
import {
  OmitType,
  PartialType,
} from '@common/decorators/expose-swagger/mapped-types.util';
import { Retention } from '@prisma-generated/client';
import { CreateWeddingDto } from './create-wedding.dto';

export class UpdateWeddingDto extends PartialType(
  OmitType(CreateWeddingDto, [
    'events',
    'sections',
    'draftId',
    'musicTrackId',
  ] as const),
) {
  /** Null for no music. */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID('all', {
    message: 'Pick a track from the library, or choose no music.',
  })
  musicTrackId?: string | null;

  /** Only the couple (owner or co-host) can change this. */
  @ApiPropertyOptional({ enum: Retention, enumName: 'Retention' })
  @IsOptional()
  @IsEnum(Retention, { message: 'Choose how long to keep guest details.' })
  retention?: Retention;

  /** ona.app/{slug}. The old one keeps working. */
  @ApiPropertyOptional({ example: 'tolu-and-marco' })
  @IsOptional()
  @IsString({ message: 'Choose a link name.' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  slug?: string;
}
