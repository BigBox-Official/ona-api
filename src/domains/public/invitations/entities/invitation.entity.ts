import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { InvitationDto } from '@prisma-generated/dto';
import { EMBLEMS, type EmblemId } from '@ona-domain/emblems';
import {
  INVITATION_KINDS,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import {
  NAME_STYLES,
  PALETTES,
  THEMES,
  type NameStyle,
  type Palette,
  type Theme,
} from '@ona-domain/look';

@ExposeSwagger()
export class InvitationEntity extends PickType(InvitationDto, [
  'id',
  'slug',
  'name',
  'noDateYet',
  'timezone',
  'position',
  'state',
  'publishedAt',
  'access',
  'accessCode',
  'capacity',
  'createdAt',
  'updatedAt',
]) {
  // Text in the database, so the lists are named here for the generated SDKs.
  @ApiProperty({ enum: INVITATION_KINDS, enumName: 'InvitationKind' })
  kind!: InvitationKind;

  @ApiProperty({ enum: THEMES, enumName: 'Theme' })
  theme!: Theme;

  @ApiProperty({ enum: PALETTES, enumName: 'Palette' })
  palette!: Palette;

  @ApiProperty({ enum: NAME_STYLES, enumName: 'NameStyle' })
  nameStyle!: NameStyle;

  @ApiProperty({ enum: EMBLEMS, enumName: 'Emblem' })
  emblem!: EmblemId;

  @ApiProperty()
  weddingId!: string;

  @ApiProperty({ type: 'string', nullable: true })
  musicTrackId!: string | null;

  @ApiProperty({ type: 'string', format: 'date', nullable: true })
  date!: string | null;

  @ApiProperty({
    description: 'Live, and what guests would see differs from what they see',
  })
  hasUnpublishedChanges!: boolean;

  @ApiPropertyOptional({
    description:
      'After a date change: parties who had replied, so the app can offer to tell them',
  })
  affectedReplies?: number;
}
