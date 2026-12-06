import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { AUDIT_ACTIONS, type AuditActionName } from '@ona-domain/audit';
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

  @ApiPropertyOptional({ enum: AUDIT_ACTIONS, enumName: 'AuditAction' })
  @IsOptional()
  @IsIn(AUDIT_ACTIONS)
  action?: AuditActionName;

  @ApiPropertyOptional({
    example: 'user.suspended',
    description: 'For `action=admin`: meta.operation',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  operation?: string;
}
