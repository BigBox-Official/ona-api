import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiExtension } from '@nestjs/swagger';

export const IS_OPTIONAL_AUTH_KEY = 'isOptionalAuth';

/**
 * Allows anyone, but sets the current user when a valid token is sent. Marked
 * in the OpenAPI document as a token that may be sent, not one that must be.
 */
export const OptionalAuth = () =>
  applyDecorators(
    SetMetadata(IS_OPTIONAL_AUTH_KEY, true),
    ApiExtension('x-auth', 'optional'),
  );
