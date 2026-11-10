import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { KeepsakeStatus } from '@prisma-generated/client';
import { AdminListDto } from '../../dto/admin-list.dto';

export class AdminKeepsakeFilterDto extends AdminListDto {
  @ApiPropertyOptional({ enum: KeepsakeStatus, enumName: 'KeepsakeStatus' })
  @IsOptional()
  @IsEnum(KeepsakeStatus, {
    message: 'Pick queued, making, ready, failed or expired.',
  })
  status?: KeepsakeStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Send the wedding ID as a UUID.' })
  weddingId?: string;
}
