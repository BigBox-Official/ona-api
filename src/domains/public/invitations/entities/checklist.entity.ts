import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

@ExposeSwagger()
export class ChecklistItemEntity {
  @ApiProperty({ description: 'A section key, or `date`', example: 'where' })
  section!: string;

  @ApiProperty({ example: 'Add the venue, or switch Where & when off.' })
  message!: string;
}

@ExposeSwagger()
export class ChecklistEntity {
  @ApiProperty({ description: 'Publishing is blocked until these are fixed' })
  canPublish!: boolean;

  @ApiProperty({ type: () => ChecklistItemEntity, isArray: true })
  @Type(() => ChecklistItemEntity)
  blockers!: ChecklistItemEntity[];

  @ApiProperty({ type: () => ChecklistItemEntity, isArray: true })
  @Type(() => ChecklistItemEntity)
  warnings!: ChecklistItemEntity[];
}
