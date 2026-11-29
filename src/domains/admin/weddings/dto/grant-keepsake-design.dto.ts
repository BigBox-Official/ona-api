import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import {
  KEEPSAKE_DESIGNS,
  type KeepsakeDesign,
} from '@ona-domain/keepsake-designs';

export class GrantKeepsakeDesignDto {
  @ApiProperty({ enum: KEEPSAKE_DESIGNS })
  @IsIn(KEEPSAKE_DESIGNS, {
    message: 'Choose Classic, Heirloom or Signature.',
  })
  design!: KeepsakeDesign;
}
