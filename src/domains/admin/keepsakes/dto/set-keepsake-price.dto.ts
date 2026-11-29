import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, Matches, Max, Min } from 'class-validator';
import {
  KEEPSAKE_DESIGNS,
  type KeepsakeDesign,
} from '@ona-domain/keepsake-designs';

export class SetKeepsakePriceDto {
  @ApiProperty({ enum: KEEPSAKE_DESIGNS })
  @IsIn(KEEPSAKE_DESIGNS, {
    message: 'Choose Classic, Heirloom or Signature.',
  })
  design!: KeepsakeDesign;

  @ApiProperty({ example: 'USD', description: 'ISO currency code, upper case' })
  @Matches(/^[A-Z]{3}$/, {
    message: 'Use a three-letter currency code in capitals, like NGN.',
  })
  currency!: string;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    example: 1000,
    description: 'Minor units (kobo, cents). 0 makes the design free.',
  })
  @IsInt({ message: 'Use a whole number of minor units, like 600000 kobo.' })
  @Min(0, { message: 'A price can’t be negative. Use 0 for free.' })
  @Max(100_000_000)
  amount!: number;
}
