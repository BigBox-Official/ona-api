import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Equals,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RefundKeepsakePaymentDto {
  @ApiProperty({
    enum: ['REFUND'],
    description: 'Type REFUND: this sends money back to the buyer.',
  })
  @Equals('REFUND', { message: 'Type REFUND to give the money back.' })
  confirm!: 'REFUND';

  @ApiPropertyOptional({
    type: 'integer',
    description:
      'Minor units. Left out, the whole price is refunded; less is a partial refund (the design stays unlocked).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Use a whole number of the smallest unit, like kobo.' })
  @Min(1, { message: 'Refund at least 1.' })
  @Max(2_000_000_000)
  amount?: number;

  @ApiProperty({
    minLength: 10,
    maxLength: 200,
    description: 'Why, kept in the audit log and at the provider.',
  })
  @IsString()
  @MinLength(10, { message: 'Say why, in at least 10 characters.' })
  @MaxLength(200, { message: 'Keep the reason under 200 characters.' })
  reason!: string;
}
