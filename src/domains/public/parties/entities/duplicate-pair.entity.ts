import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { PartyEntity } from './party.entity';

/** A flagged party and the earlier one it may duplicate. */
@ExposeSwagger()
export class DuplicatePairEntity {
  @ApiProperty({ type: () => PartyEntity })
  @Type(() => PartyEntity)
  party!: PartyEntity;

  @ApiProperty({ type: () => PartyEntity })
  @Type(() => PartyEntity)
  duplicateOf!: PartyEntity;
}
