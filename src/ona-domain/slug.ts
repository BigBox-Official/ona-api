/** Rules for a wedding's link name: {domain}/{slug}. */

export const SLUG_MIN = 3;
export const SLUG_MAX = 60;
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Paths Ona uses or may use itself, so no wedding can take them. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  'about',
  'account',
  'admin',
  'api',
  'api-docs',
  'app',
  'assets',
  'blog',
  'docs',
  'download',
  'h',
  'health',
  'help',
  'i',
  'login',
  'me',
  'ona',
  'p',
  'preview',
  'pricing',
  'privacy',
  'public',
  'r',
  'settings',
  'signin',
  'signup',
  'static',
  'support',
  'terms',
  'v1',
  'www',
]);

export type SlugProblem = 'format' | 'reserved';

export function slugProblem(slug: string): SlugProblem | null {
  if (
    slug.length < SLUG_MIN ||
    slug.length > SLUG_MAX ||
    !SLUG_PATTERN.test(slug)
  ) {
    return 'format';
  }
  return RESERVED_SLUGS.has(slug) ? 'reserved' : null;
}

export const SLUG_MESSAGES = {
  format: `Use ${SLUG_MIN} to ${SLUG_MAX} lowercase letters, numbers and dashes.`,
  reserved: 'That link name is reserved. Try another.',
  taken: 'That link name is taken. Try another.',
} as const;
