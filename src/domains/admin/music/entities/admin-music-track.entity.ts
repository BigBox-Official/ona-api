import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

@ExposeSwagger()
export class AdminMusicTrackEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ type: 'string', nullable: true })
  version!: string | null;

  @ApiProperty()
  durationSec!: number;

  @ApiProperty()
  sampleUrl!: string;

  @ApiProperty()
  opusUrl!: string;

  @ApiProperty()
  aacUrl!: string;

  @ApiProperty()
  license!: string;

  @ApiProperty()
  active!: boolean;

  @ApiProperty()
  position!: number;

  @ApiProperty({
    description:
      'Invitations using it now (drafts included). Published invitations keep their copy of the track either way.',
  })
  invitationCount!: number;

  @ApiProperty()
  createdAt!: Date;
}
