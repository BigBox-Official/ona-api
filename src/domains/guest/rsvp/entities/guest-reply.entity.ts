import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import {
  DIETS,
  MEMBER_TYPES,
  type Diet,
  type MemberType,
} from '@ona-domain/guest-book';
import { SongRequestEntity, SongRequestField } from './song-request.entity';

@ExposeSwagger()
export class GuestReplyMemberEntity {
  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: MEMBER_TYPES })
  type!: MemberType;

  @ApiProperty({ enum: DIETS, isArray: true })
  diet!: Diet[];

  @ApiProperty({ type: 'string', nullable: true })
  dietNote!: string | null;
}

@ExposeSwagger()
export class GuestContactEntity {
  @ApiProperty({ type: 'string', nullable: true })
  phone!: string | null;

  @ApiProperty({ type: 'string', nullable: true })
  email!: string | null;
}

/** A guest's reply, as the invite page shows it back to them. */
@ExposeSwagger()
export class GuestReplyEntity {
  @ApiProperty({ enum: ['none', 'attending', 'declined'] })
  response!: 'none' | 'attending' | 'declined';

  @ApiProperty({
    type: () => GuestReplyMemberEntity,
    isArray: true,
    description:
      'Who is coming, the guest first. Only the guest for a decline.',
  })
  @Type(() => GuestReplyMemberEntity)
  members!: GuestReplyMemberEntity[];

  @ApiProperty({ type: () => SongRequestEntity, nullable: true })
  @SongRequestField()
  song!: SongRequestEntity | null;

  @ApiProperty({ type: 'string', nullable: true })
  message!: string | null;

  @ApiProperty({ type: 'string', format: 'date-time', nullable: true })
  repliedAt!: Date | null;

  @ApiPropertyOptional({
    type: () => GuestContactEntity,
    description: 'Open-link guests only: the contact they gave',
  })
  @Type(() => GuestContactEntity)
  contact?: GuestContactEntity;

  @ApiPropertyOptional({
    description:
      'After an open-link reply: where the link to change it was sent',
    enum: ['phone', 'email'],
    isArray: true,
  })
  editLinkSentTo?: ('phone' | 'email')[];

  @ApiPropertyOptional({
    description:
      'The link to change this reply. Only in the answer to a new open-link reply, and never again: show it so the guest can save it. Anyone with it can change the reply.',
  })
  editLink?: string;
}
