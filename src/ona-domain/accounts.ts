/**
 * How people sign in and how codes are delivered. Text in the database,
 * validated against these lists, so a new sign-in method or channel (email, say)
 * is an entry here plus the code that handles it, with no migration.
 */

/** Sign-in methods an account can hold (an `AuthIdentity`). */
export const AUTH_PROVIDERS = ['apple', 'google', 'phone'] as const;
export type AuthProviderName = (typeof AUTH_PROVIDERS)[number];

/** How a session was signed in. Admin routes only accept `admin_password`. */
export const SESSION_METHODS = [
  'phone',
  'apple',
  'google',
  'admin_password',
] as const;
export type SessionMethodName = (typeof SESSION_METHODS)[number];

/** Why a code was sent. The stored values are these exact strings. */
export const OTP_PURPOSES = [
  'signin',
  'contributor',
  'change-phone',
  'find-rsvp',
] as const;
export type OtpPurposeName = (typeof OTP_PURPOSES)[number];

/** Where a code is delivered. */
export const OTP_CHANNELS = ['whatsapp', 'sms'] as const;
export type OtpChannelName = (typeof OTP_CHANNELS)[number];
