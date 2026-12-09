import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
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
  // Names, link name and currency show on live invitations straight away. The link name follows the names; it isn't sent.

  /** Only the couple (owner or co-host) can change this. */
  @ApiPropertyOptional({ enum: Retention, enumName: 'Retention' })
  @IsOptional()
  @IsEnum(Retention, { message: 'Choose how long to keep guest details.' })
  retention?: Retention;
}
