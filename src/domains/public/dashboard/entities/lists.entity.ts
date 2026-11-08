import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { DIETS } from '@ona-domain/guest-book';

@ExposeSwagger()
export class DietPersonEntity {
  @ApiProperty() memberId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() partyId!: string;
  @ApiProperty() partyName!: string;
  @ApiProperty({
    type: 'string',
    nullable: true,
    description: 'Their own words: highlight it',
  })
  note!: string | null;
}

@ExposeSwagger()
export class DietGroupEntity {
  @ApiProperty({ enum: DIETS }) diet!: string;
  @ApiProperty({ example: 'Gluten-free' }) label!: string;
  @ApiProperty() count!: number;
  @ApiProperty({ type: () => DietPersonEntity, isArray: true })
  @Type(() => DietPersonEntity)
  people!: DietPersonEntity[];
}

@ExposeSwagger()
export class DietaryListEntity {
  @ApiProperty({
    description: 'People coming; across all events each person counts once',
  })
  coming!: number;
  @ApiProperty() withNeeds!: number;
  @ApiProperty({
    type: () => DietGroupEntity,
    isArray: true,
    description: 'Most common first',
  })
  @Type(() => DietGroupEntity)
  groups!: DietGroupEntity[];
}

@ExposeSwagger()
export class RequesterEntity {
  @ApiProperty() partyId!: string;
  @ApiProperty() partyName!: string;
}

@ExposeSwagger()
export class SongRequestGroupEntity {
  @ApiProperty({ type: 'string', nullable: true }) title!: string | null;
  @ApiProperty({ type: 'string', nullable: true }) artist!: string | null;
  @ApiProperty() rawText!: string;
  @ApiProperty({ description: 'Typed freely, not picked from search' })
  asTyped!: boolean;
  @ApiProperty({ type: 'string', nullable: true }) artworkUrl!: string | null;
  @ApiProperty({ description: 'Shown as "×3"' }) count!: number;
  @ApiProperty({ type: () => RequesterEntity, isArray: true })
  @Type(() => RequesterEntity)
  requestedBy!: RequesterEntity[];
}

@ExposeSwagger()
export class MessageEntity {
  @ApiProperty() partyId!: string;
  @ApiProperty() partyName!: string;
  @ApiProperty() invitationId!: string;
  @ApiProperty({ enum: ['attending', 'declined'] }) response!: string;
  @ApiProperty() message!: string;
  @ApiProperty({ type: 'string', format: 'date-time', nullable: true })
  repliedAt!: Date | null;
}

@ExposeSwagger()
export class SideCountsEntity {
  @ApiProperty() bride!: number;
  @ApiProperty() groom!: number;
  @ApiProperty() both!: number;
}

@ExposeSwagger()
export class HeadcountEntity {
  @ApiProperty() invitationId!: string;
  @ApiProperty() adults!: number;
  @ApiProperty() children!: number;
  @ApiProperty() total!: number;
  @ApiProperty({ type: () => SideCountsEntity })
  @Type(() => SideCountsEntity)
  bySide!: SideCountsEntity;
}
