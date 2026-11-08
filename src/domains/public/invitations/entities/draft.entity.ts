import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { InvitationState } from '@prisma-generated/client';
import { InvitationContentDto } from '../dto/invitation-content.dto';

@ExposeSwagger()
export class DraftEntity {
  @ApiProperty()
  invitationId!: string;

  @ApiProperty({ enum: InvitationState, enumName: 'InvitationState' })
  state!: InvitationState;

  @ApiProperty()
  hasUnpublishedChanges!: boolean;

  // Validated on every write, so it's passed through as stored rather than
  // filtered against classes that don't mark their fields for exposure.
  @ApiProperty({ type: () => InvitationContentDto })
  @Transform(({ obj }: { obj: { content: unknown } }) => obj.content)
  content!: Record<string, unknown>;
}
