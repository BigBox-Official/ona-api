import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { registerDecorator, ValidateIf } from 'class-validator';
import {
  GUEST_PHONE_MESSAGES,
  normalizePhone,
  parseGuestPhone,
} from '@ona-domain/phone';

/**
 * A guest's phone number in E.164, with copy about the guest's number rather
 * than the user's own. Optional; null clears it on update. `lenient` is for
 * guests typing their own number on the invitation (see `parseGuestPhone`).
 */
export function GuestPhoneField({
  lenient = false,
}: { lenient?: boolean } = {}): PropertyDecorator {
  return applyDecorators(
    ApiPropertyOptional({
      type: String,
      example: '+2348012345678',
      nullable: true,
    }),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? normalizePhone(value) : value,
    ),
    ValidateIf((_, value) => value !== undefined && value !== null),
    (target: object, propertyName: string | symbol) =>
      registerDecorator({
        name: 'isGuestPhone',
        target: target.constructor,
        propertyName: propertyName as string,
        options: {
          message: ({ value }) => {
            const result =
              typeof value === 'string'
                ? parseGuestPhone(value, undefined, { lenient })
                : undefined;
            return result && 'problem' in result
              ? GUEST_PHONE_MESSAGES[result.problem]
              : GUEST_PHONE_MESSAGES['country-code'];
          },
        },
        validator: {
          validate: (value: unknown) =>
            typeof value === 'string' &&
            'phone' in parseGuestPhone(value, undefined, { lenient }),
        },
      }),
  );
}
