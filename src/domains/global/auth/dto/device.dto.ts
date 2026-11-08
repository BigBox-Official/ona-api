import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { Platform } from '@prisma-generated/client';

/** The device signing in, shown later under Sign-in & security. */
export class DeviceDto {
  @ApiProperty({ enum: Platform, enumName: 'Platform' })
  @IsEnum(Platform)
  platform!: Platform;

  @ApiPropertyOptional({ example: "Tolu's iPhone" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  deviceName?: string;

  /**
   * A random UUID the app generates once and keeps in secure storage. Signing in
   * again on the same device replaces its old session instead of adding one.
   */
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Send the device ID as a UUID.' })
  deviceId?: string;
}
