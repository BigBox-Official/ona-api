import type { EnvConfig } from '@shared/config/config.service';
import { PHONE_NUMBER } from '@utils/functions/redact';

/**
 * Observe stores each request's URL path as sent. Paths matched here carry a
 * guest or helper credential (or are health probes), so they are never traced.
 */
// The `api/` prefix is optional so these hold if the prefix is dropped later.
// Open links (`/i/{weddingSlug}/{invSlug}`) hold no credential, so they stay
// traced; personal links (`/i/{weddingSlug}/p/{token}`) don't.
const UNTRACED_PATHS =
  /^\/(?:api\/)?(?:health(?:[/?]|$)|i\/[^/?#]+\/p(?:[/?#]|$)|(?:r|h|preview)\/|v1\/public\/(?:rsvp|helpers|keepsake-downloads|pages\/(?:personal|edit|preview))\/)/;

/**
 * `?l=` (open link code), `?t=` (preview token), `?ticket=` (realtime channel),
 * `?search=` (guest search: names, phone numbers) and `?signature=` (a file
 * download link, such as a keepsake PDF) values in a traced URL.
 */
const SENSITIVE_QUERY_VALUES =
  /(?<=[?&](?:l|t|search|ticket|signature)=)[^&#]*/g;

export function isUntracedPath(url: string): boolean {
  return UNTRACED_PATHS.test(url);
}

export function observeOptions(env: EnvConfig) {
  const { appKey, appSecret } = env.observe;

  return {
    // Off without credentials, and always off under test.
    enabled: Boolean(appKey && appSecret) && env.environment !== 'test',
    appKey,
    appSecret,
    serviceId: 'ona-api',
    http: {
      ignore: (req: { url: string }) => isUntracedPath(req.url),
      queryParamsObfuscateRegex: SENSITIVE_QUERY_VALUES,
      // Request bodies hold guest names, phone numbers and dietary needs.
      capture: { body: false },
    },
    redaction: {
      patterns: [PHONE_NUMBER],
      keys: [
        'phone',
        'email',
        'token',
        'editToken',
        'accessCode',
        'dietNote',
        'code',
        'identityToken',
        'idToken',
        'refresh',
        'access',
        'password',
        'newPassword',
        'currentPassword',
        'temporaryPassword',
        'recoveryCode',
        'recoveryCodes',
        'secret',
        'otpauthUri',
        'challengeToken',
      ],
    },
  };
}
