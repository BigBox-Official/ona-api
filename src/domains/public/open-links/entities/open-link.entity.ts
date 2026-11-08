import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { OpenLinkDto } from '@prisma-generated/dto';
import { openLinkUrl } from '@utils/functions/guest-urls';

@ExposeSwagger()
export class OpenLinkEntity extends PickType(OpenLinkDto, [
  'id',
  'label',
  'code',
  'plusOnes',
  'partyLimit',
  'requiresApproval',
  'closeOnReplyBy',
  'accepting',
  'viewCount',
  'createdAt',
]) {
  @ApiProperty()
  invitationId!: string;

  @ApiProperty({
    description:
      'The main link: the bare invitation URL. It can be paused, not deleted.',
  })
  isDefault!: boolean;

  @ApiProperty({
    example: openLinkUrl('https://...', 'tolu-marco', 'trad', '...'),
  })
  url!: string;

  @ApiProperty({ description: 'Parties coming through this link' })
  replies!: number;

  @ApiProperty({ description: 'Replies waiting for the couple’s OK' })
  pendingApprovals!: number;
}
