import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

/**
 * Why someone is signing in. Only `signup` (the wizard saving an invitation)
 * and `invite` (joining as a helper) may create an account; a plain `signin`
 * with an unknown number or identity is `404 NO_ACCOUNT`. A guard against
 * mistakes, not abuse: the API can't check that a client is honest.
 */
export const SIGN_IN_PURPOSES = ['signin', 'signup', 'invite'] as const;
export type SignInPurpose = (typeof SIGN_IN_PURPOSES)[number];

export const SIGN_IN_PURPOSE_DESCRIPTION =
  '`signin` only signs in to an account that exists (`404 NO_ACCOUNT` otherwise, after the code or token has proved ownership). `signup` (the wizard) and `invite` (joining as a helper) create the account if there is none. Defaults to `signin`.';

/** The optional `purpose` field for Apple and Google sign-in. */
export function SignInPurposeField() {
  return function (target: object, key: string) {
    ApiPropertyOptional({
      enum: SIGN_IN_PURPOSES,
      default: 'signin',
      description: SIGN_IN_PURPOSE_DESCRIPTION,
    })(target, key);
    IsOptional()(target, key);
    IsIn(SIGN_IN_PURPOSES)(target, key);
  };
}
