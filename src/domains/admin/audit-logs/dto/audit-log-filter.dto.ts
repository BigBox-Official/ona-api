import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { AuditAction } from '@prisma-generated/client';
import { AdminListDto } from '../../dto/admin-list.dto';

export class AuditLogFilterDto extends AdminListDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  weddingId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Who did it' })
  @IsOptional()
  @IsUUID()
  actorUserId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Admin actions on this account (meta.userId)',
  })
  @IsOptional()
  @IsUUID()
  targetUserId?: string;

  @ApiPropertyOptional({ enum: AuditAction, enumName: 'AuditAction' })
  @IsOptional()
  @IsEnum(AuditAction)
  action?: AuditAction;

  @ApiPropertyOptional({
    example: 'user.suspended',
    description: 'For `action=admin`: meta.operation',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  operation?: string;
}
