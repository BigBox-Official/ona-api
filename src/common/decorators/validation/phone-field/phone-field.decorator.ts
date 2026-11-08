import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, Matches } from 'class-validator';
import { E164_PHONE, normalizePhone } from '@ona-domain/phone';

/** A phone number, normalised to E.164. */
export function PhoneField(options: { optional?: boolean } = {}) {
  return applyDecorators(
    ApiProperty({ example: '+2348012345678', required: !options.optional }),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? normalizePhone(value) : value,
    ),
    ...(options.optional ? [IsOptional()] : []),
    Matches(E164_PHONE, {
      message: 'Include your country code, like +234, then your number.',
    }),
  );
}
