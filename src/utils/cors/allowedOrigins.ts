/** Production web origins. Add the Angular app's origin once hosting is decided. */
export const AllowedOrigins: string[] = [
  'http://localhost:4200',
  'https://www.ona.app',
  'https://ona-admin-psi.vercel.app',
  'https://ona-frontend.vercel.app'
];

/** Native apps send no Origin header, so CORS doesn't apply to them. */
export function isAllowedOrigin(
  origin: string | undefined,
  production: boolean,
): boolean {
  return !origin || !production || AllowedOrigins.includes(origin);
}
