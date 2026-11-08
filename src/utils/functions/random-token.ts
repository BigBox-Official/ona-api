import { randomBytes } from 'node:crypto';

/** A URL-safe random token. 18 bytes is 144 bits, written as 24 characters. */
export function randomToken(bytes = 18): string {
  return randomBytes(bytes).toString('base64url');
}
