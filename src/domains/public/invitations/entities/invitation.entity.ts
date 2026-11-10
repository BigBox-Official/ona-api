import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { InvitationDto } from '@prisma-generated/dto';

@ExposeSwagger()
export class InvitationEntity extends PickType(InvitationDto, [
  'id',
  'slug',
  'kind',
  'name',
  'noDateYet',
  'timezone',
  'position',
  'state',
  'publishedAt',
  'access',
  'accessCode',
  'capacity',
  'theme',
  'palette',
  'nameStyle',
  'emblem',
  'createdAt',
  'updatedAt',
]) {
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
