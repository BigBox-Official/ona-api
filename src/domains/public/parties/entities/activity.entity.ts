import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { PickType } from '@common/decorators/expose-swagger/mapped-types.util';
import { WeddingRole } from '@prisma-generated/client';
import { ActivityDto } from '@prisma-generated/dto';
import { ACTIVITY_KINDS, type ActivityKind } from '@ona-domain/guest-book';
import { Constants } from '@utils/constants/constants';

@ExposeSwagger()
export class ActorEntity {
  @ApiProperty()
  memberId!: string;

  @ApiProperty({ type: 'string', nullable: true })
  name!: string | null;

  @ApiProperty({ enum: WeddingRole, enumName: 'WeddingRole' })
  role!: WeddingRole;
}

@ExposeSwagger()
export class ActivityEntity extends PickType(ActivityDto, [
  'id',
  'meta',
  'at',
]) {
  // Text in the database, so the list is named here for the generated SDKs.
  @ApiProperty({ enum: ACTIVITY_KINDS, enumName: 'ActivityKind' })
  kind!: ActivityKind;

  @ApiProperty({ type: 'string', nullable: true })
  invitationId!: string | null;

  @ApiProperty({
    type: () => ActorEntity,
    nullable: true,
    description: `Null when the guest or ${Constants.APP_NAME} did it`,
  })
  @Type(() => ActorEntity)
  actor!: ActorEntity | null;
}
