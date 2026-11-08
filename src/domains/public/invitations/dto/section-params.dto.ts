import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsUUID } from 'class-validator';
import { SECTION_KEYS, type SectionKey } from '@ona-domain/invitation-content';

export class SectionParamsDto {
  @ApiProperty()
  @IsUUID('all', { message: "We couldn't find that invitation." })
  id!: string;

  @ApiProperty({ enum: SECTION_KEYS })
  @IsIn(SECTION_KEYS, { message: 'Pick one of the sections.' })
  key!: SectionKey;
}
