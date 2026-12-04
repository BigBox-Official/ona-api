import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

@ExposeSwagger()
export class HelperInviteCardEventEntity {
  @ApiProperty({ example: 'Traditional' })
  label!: string;

  @ApiProperty({ type: 'string', format: 'date', nullable: true })
  date!: string | null;
}

/**
 * All the guest app shows of a helper invite before they sign in: no role, no
 * phone number, nobody else's name, none of a contributor's limits.
 */
@ExposeSwagger()
export class HelperInviteCardEntity {
  @ApiProperty() nameA!: string;
  @ApiProperty() nameB!: string;

  @ApiProperty({
    type: 'string',
    nullable: true,
    example: 'Funmi',
    description: 'The first word of the name the couple gave the helper',
  })
  firstName!: string | null;

  @ApiProperty({
    type: () => HelperInviteCardEventEntity,
    isArray: true,
    description: 'The events they were invited to help with',
  })
  @Type(() => HelperInviteCardEventEntity)
  events!: HelperInviteCardEventEntity[];
}
