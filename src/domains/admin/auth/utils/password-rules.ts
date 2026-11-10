import { UnprocessableEntityException } from '@nestjs/common';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

/**
 * A short list of the passwords people pick most when 12 characters are
 * required (common words plus a year or a run of digits, keyboard walks). Not a
 * leaked-password database: admins also need an authenticator code, so this
 * only has to stop the obvious ones. Compared ignoring case.
 */
const COMMON_BASES = [
  'password',
  'passw0rd',
  'iloveyou',
  'welcome',
  'qwerty',
  'admin',
  'letmein',
  'sunshine',
  'football',
  'princess',
  'monkey',
  'dragon',
  'baseball',
  'superman',
  'master',
  'shadow',
  'michael',
  'jesus',
  'blessed',
  'nigeria',
  'lagos',
  'abuja',
  'onaadmin',
  'changeme',
  'secret',
  'wedding',
  'love',
];
const COMMON_SUFFIXES = [
  '1234',
  '12345',
  '123456',
  '1234567',
  '12345678',
  '2024',
  '2025',
  '2026',
  '2027',
  '123!',
  '@123',
  '!!!!',
];
const COMMON_WHOLE = [
  '123456789012',
  '1234567890123',
  '12345678901234',
  '123456123456',
  '111111111111',
  '000000000000',
  '123123123123',
  '121212121212',
  'qwertyuiop12',
  'qwertyuiopas',
  'qwertyuiopasdf',
  'asdfghjkl123',
  'asdfghjklzxc',
  '1q2w3e4r5t6y',
  '1qaz2wsx3edc',
  'zaq12wsxcde3',
  'qazwsxedcrfv',
  'abcdefghijkl',
  'abc123abc123',
  'passwordpassword',
  'iloveyouiloveyou',
  'correcthorsebatterystaple',
  'thequickbrownfox',
  'letmeinletmein',
  'administrator',
  'administrator1',
  'onaadministrator',
];

const COMMON = new Set(
  [
    ...COMMON_WHOLE,
    ...COMMON_BASES.flatMap((base) =>
      COMMON_SUFFIXES.map((suffix) => base + suffix),
    ),
    ...COMMON_BASES.map((base) => base.repeat(2)),
  ].filter((p) => p.length >= PASSWORD_MIN_LENGTH),
);

const weak = (message: string) =>
  new UnprocessableEntityException({
    code: 'WEAK_PASSWORD',
    message,
    field: 'newPassword',
  });

/**
 * At least 12 characters, not a common password, and not built from the
 * account's name or email. No rules about symbols or capitals (NIST 800-63B).
 */
export function assertStrongPassword(
  password: string,
  account: { name: string | null; email: string | null; phone: string | null },
): void {
  // Code points, not UTF-16 units, so accented letters count once.
  if (Array.from(password).length < PASSWORD_MIN_LENGTH) {
    throw weak(`Use at least ${PASSWORD_MIN_LENGTH} characters.`);
  }
  const lower = password.toLowerCase();
  if (COMMON.has(lower) || new Set(lower).size <= 3) {
    throw weak('That password is too easy to guess. Try a longer phrase.');
  }

  const personal = [
    ...(account.name?.toLowerCase().split(/\s+/) ?? []),
    account.email?.toLowerCase().split('@')[0],
    account.phone?.replace(/\D/g, '').slice(-7),
  ].filter((part): part is string => !!part && part.length >= 3);
  if (personal.some((part) => lower.includes(part))) {
    throw weak("Don't use your name, email or phone number in your password.");
  }
}
