import {
  UnprocessableEntityException,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';

interface Failure {
  field: string;
  message: string;
}

/** The first failure in a tree of errors, with its path: `members.0.name`. */
function firstFailure(
  errors: ValidationError[],
  parent = '',
): Failure | undefined {
  for (const error of errors) {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const [message] = Object.values(error.constraints ?? {});

    if (message) return { field, message };

    const nested = firstFailure(error.children ?? [], field);
    if (nested) return nested;
  }

  return undefined;
}

export function validationException(errors: ValidationError[]) {
  const failure = firstFailure(errors);

  return new UnprocessableEntityException({
    code: 'VALIDATION_FAILED',
    message: failure?.message ?? 'Check your details and try again.',
    ...(failure && { field: failure.field }),
  });
}

export function createValidationPipe() {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    stopAtFirstError: true,
    exceptionFactory: validationException,
  });
}
