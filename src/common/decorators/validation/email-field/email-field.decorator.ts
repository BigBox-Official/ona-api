import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, MaxLength } from 'class-validator';

/**
 * An email address someone signs in with, trimmed and lowercased. Gmail dots
 * and `+tags` are kept: they're part of the address.
 */
export function EmailField(options: { optional?: boolean } = {}) {
  const message = 'Enter your email, like name@example.com.';
  return applyDecorators(
    ApiProperty({ example: 'name@example.com', required: !options.optional }),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim().toLowerCase() : value,
    ),
    ...(options.optional ? [IsOptional()] : []),
    MaxLength(254, { message }),
    IsEmail({}, { message }),
  );
}
