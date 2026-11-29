/** `/api/v1/foo/?x=1` → `/api/v1/foo`. */
export function pathOf(url: string | undefined): string {
  const path = (url ?? '').split('?')[0];
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

const API = '/api/';
const APP_CONFIG = '/api/v1/public/app-config';

const is = (path: string, prefix: string) =>
  path === prefix || path.startsWith(`${prefix}/`);

/**
 * Routes neither maintenance mode nor the version check ever touch: how the
 * apps learn the message, the admin portal (an admin has to be able to switch
 * it off), the payment and store notifications (they must still settle),
 * health checks, and everything outside `/api` (the guest pages and assets).
 */
export function isAlwaysOpen(path: string): boolean {
  return (
    !path.startsWith(API) ||
    path === APP_CONFIG ||
    is(path, '/api/v1/admin') ||
    is(path, '/api/v1/payments') ||
    is(path, '/api/health')
  );
}

/** Guest routes that only read: the page as JSON, the reply they sent, song search, the opened beacon. */
function isGuestRead(method: string, path: string): boolean {
  return (
    (method === 'GET' &&
      (is(path, '/api/v1/public/pages') ||
        is(path, '/api/v1/public/rsvp') ||
        is(path, '/api/v1/songs') ||
        is(path, '/api/v1/public/keepsake-downloads'))) ||
    (method === 'POST' && path === '/api/v1/public/opened')
  );
}

/** A guest sending something: these get the guest's own message, not the couple's. */
export function isGuestWrite(method: string, path: string): boolean {
  return (
    method === 'POST' &&
    (path === '/api/v1/public/rsvp' || path === '/api/v1/public/unlock')
  );
}

export function isExemptFromMaintenance(method: string, path: string) {
  return isAlwaysOpen(path) || isGuestRead(method, path);
}

/** The version check also leaves sign-out and refresh alone, so an old build can still end its session. */
export function isExemptFromVersionCheck(path: string) {
  return (
    isAlwaysOpen(path) ||
    path === '/api/v1/auth/refresh' ||
    path === '/api/v1/auth/logout'
  );
}
