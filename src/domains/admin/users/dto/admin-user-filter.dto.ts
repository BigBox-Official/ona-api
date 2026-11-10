import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsOptional } from 'class-validator';
import { UserRole } from '@prisma-generated/client';
import { AdminSearchListDto } from '../../dto/admin-list.dto';

export const USER_STATUSES = [
  'active',
  'suspended',
  'deleted',
  'purged',
] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export class AdminUserFilterDto extends AdminSearchListDto {
  @ApiPropertyOptional({ enum: UserRole, enumName: 'UserRole' })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({ enum: USER_STATUSES })
  @IsOptional()
  @IsIn(USER_STATUSES)
  status?: UserStatus;
}
