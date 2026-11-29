import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';

export const IMPORT_OUTCOMES = ['added', 'needs-fix', 'duplicate'] as const;
export type ImportOutcome = (typeof IMPORT_OUTCOMES)[number];

@ExposeSwagger()
export class ImportRowResultEntity {
  @ApiProperty({ description: "The row's index in the request" })
  row!: number;

  @ApiProperty({ enum: IMPORT_OUTCOMES })
  outcome!: ImportOutcome;

  @ApiPropertyOptional({
    description:
      'added: the new party. duplicate: the party already on the list with that phone or email.',
  })
  partyId?: string;

  @ApiPropertyOptional({ description: 'needs-fix: the field to fix' })
  field?: string;

  @ApiPropertyOptional({ description: 'needs-fix: what to do' })
  message?: string;
}

@ExposeSwagger()
export class ImportResultEntity {
  @ApiProperty()
  added!: number;

  @ApiProperty({ type: () => ImportRowResultEntity, isArray: true })
  @Type(() => ImportRowResultEntity)
  results!: ImportRowResultEntity[];
}

export const CHECK_OUTCOMES = ['ok', 'needs-fix', 'duplicate'] as const;
export type CheckOutcome = (typeof CHECK_OUTCOMES)[number];

@ExposeSwagger()
export class ImportRowCheckEntity {
  @ApiProperty({ description: "The row's index in the request" })
  row!: number;

  @ApiProperty({ enum: CHECK_OUTCOMES })
  outcome!: CheckOutcome;

  @ApiPropertyOptional({ description: 'needs-fix: the field to fix' })
  field?: string;

  @ApiPropertyOptional({ description: 'needs-fix: what to do' })
  message?: string;

  @ApiPropertyOptional({
    description:
      'duplicate: the party already on the list with that phone or email',
  })
  partyId?: string;

  @ApiPropertyOptional({ description: "duplicate: that party's name" })
  partyName?: string;
}

@ExposeSwagger()
export class ImportCheckEntity {
  @ApiProperty({ type: () => ImportRowCheckEntity, isArray: true })
  @Type(() => ImportRowCheckEntity)
  results!: ImportRowCheckEntity[];
}
