import { UnprocessableEntityException } from '@nestjs/common';

/** The same 422 the validation pipe sends, for rules that need more than one field. */
export function validationFailed(field: string, message: string) {
  return new UnprocessableEntityException({
    code: 'VALIDATION_FAILED',
    message,
    field,
  });
}
