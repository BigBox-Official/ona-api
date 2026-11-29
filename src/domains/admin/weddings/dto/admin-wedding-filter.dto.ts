import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { AdminSearchListDto } from '../../dto/admin-list.dto';
import { WEDDING_STATUSES, type WeddingStatus } from '../admin-wedding-status';

export class AdminWeddingFilterDto extends AdminSearchListDto {
  @ApiPropertyOptional({ enum: WEDDING_STATUSES })
  @IsOptional()
  @IsIn(WEDDING_STATUSES)
  status?: WeddingStatus;
}

export class AdminGuestFilterDto extends AdminSearchListDto {
  @ApiPropertyOptional({
    description: 'Also guests removed in the last 30 days (Undo window)',
  })
  @IsOptional()
  @Transform(
    ({ value }: { value: unknown }) => value === true || value === 'true',
  )
  @IsBoolean()
  includeRemoved?: boolean;
}

export class AdminGuestListFilterDto extends AdminGuestFilterDto {
  @ApiPropertyOptional({
    description:
      'Send true on the request that opens the guest list (the "Show the guest list" press). It always writes an audit entry, even inside the 15-minute window. It can only add entries, never skip them.',
  })
  @IsOptional()
  @Transform(
    ({ value }: { value: unknown }) => value === true || value === 'true',
  )
  @IsBoolean()
  opened?: boolean;
}
