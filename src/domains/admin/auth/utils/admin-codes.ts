import { createHash, randomInt } from 'node:crypto';

// 32 characters without 0/O or 1/I, so a code read aloud or copied by hand
// can't be mistyped: 5 bits each.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function groups(count: number, size = 5): string {
  const parts: string[] = [];
  for (let g = 0; g < count; g += 1) {
    let part = '';
    for (let i = 0; i < size; i += 1)
      part += ALPHABET[randomInt(ALPHABET.length)];
    parts.push(part);
  }
  return parts.join('-');
}

/** Made by Ona, never chosen by an admin: 100 bits, like `K7QPM-…` (23 characters). */
export function newTemporaryPassword(): string {
  return groups(4);
}

export const RECOVERY_CODE_COUNT = 10;

/** `XXXXX-XXXXX`, 50 bits each. */
export function newRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => groups(2));
}

/**
 * Codes are random and high-entropy, so a plain SHA-256 is enough (no slow
 * hash). Case, spaces and dashes don't matter.
 */
export function hashRecoveryCode(code: string): string {
  const normal = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return createHash('sha256').update(`ona:recovery:${normal}`).digest('hex');
}

/** Single-use sign-in challenges and lockout keys are looked up by hash. */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
