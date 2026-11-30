export const PHONE_NUMBER = /\+[1-9]\d{7,14}/g;

const EMAIL_ADDRESS = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

const DATABASE_CREDENTIALS = /(postgres(?:ql)?:\/\/)[^\s@/]+@/g;

const TOKEN_IN_PATH = /(\/(?:i|r|h|preview|v1\/public\/rsvp)\/)[^\s/?#"']+/g;

// Ona Admin: passwords (temporary or not), authenticator secrets and codes,
// recovery codes and sign-in challenges, and bank account numbers, as JSON or
// as key=value.
const SECRET_FIELDS =
  /("?(?:password|newPassword|currentPassword|temporaryPassword|recoveryCodes?|secret|otpauthUri|challengeToken|accountNumber|account_number)"?\s*[:=]\s*)("(?:[^"\\]|\\.)*"|\[[^\]]*\]|[^\s,&}]+)/gi;

const RESEND_KEY = /\bre_[A-Za-z0-9_]{16,}/g;
const PAYSTACK_KEY = /sk_(?:test|live)_[A-Za-z0-9]+/g;
const FLUTTERWAVE_KEY = /FLW(?:SECK|PUBK)(?:_TEST)?-[A-Za-z0-9_-]+/g;

const OTPAUTH_URI = /otpauth:\/\/\S+/g;

/** Masks guest details and credentials in text that is about to be logged. */
export function redact(text: string): string {
  return text
    .replace(OTPAUTH_URI, 'otpauth://[REDACTED]')
    .replace(RESEND_KEY, '[REDACTED]')
    .replace(PAYSTACK_KEY, '[REDACTED]')
    .replace(FLUTTERWAVE_KEY, '[REDACTED]')
    .replace(SECRET_FIELDS, '$1[REDACTED]')
    .replace(DATABASE_CREDENTIALS, '$1[REDACTED]@')
    .replace(EMAIL_ADDRESS, '[EMAIL]')
    .replace(PHONE_NUMBER, '[PHONE]')
    .replace(TOKEN_IN_PATH, '$1[TOKEN]');
}
