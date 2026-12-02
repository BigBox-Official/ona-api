import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString } from 'class-validator';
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
    // The look lives on each invitation: PATCH /invitations/:id, or apply-look.
    'nameStyle',
    'emblem',
    'theme',
    'palette',
    'musicTrackId',
  ] as const),
) {
  // Names, link name and currency show on live invitations straight away.

  /** Only the couple (owner or co-host) can change this. */
  @ApiPropertyOptional({ enum: Retention, enumName: 'Retention' })
  @IsOptional()
  @IsEnum(Retention, { message: 'Choose how long to keep guest details.' })
  retention?: Retention;

  /** {domain}/{slug}. The old one keeps working. */
  @ApiPropertyOptional({ example: 'tolu-and-marco' })
  @IsOptional()
  @IsString({ message: 'Choose a link name.' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  slug?: string;
}
