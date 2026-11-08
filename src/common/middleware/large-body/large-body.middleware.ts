import type { IncomingMessage, ServerResponse } from 'node:http';
import { json } from '@nestjs/platform-node/body-parser/body-parser';
import { Constants } from '@utils/constants/constants';

/** The only routes that accept more than the app-wide body limit. */
const LARGE_BODY_ROUTES = [
  { method: 'POST', path: /^\/api\/v1\/weddings\/[^/]+\/parties\/import\/?$/ },
];

const parseLargeJson = json({ limit: Constants.LARGE_BODY_LIMIT });

/**
 * Bodies are parsed before routing and guards, so a larger limit can't be set on
 * a controller. This must run before the app-wide parser, which then skips the
 * body it finds already read. Requiring an Authorization header keeps anonymous
 * callers at the normal limit; the route's guard still verifies the token.
 */
export function largeBodyMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: (error?: unknown) => void,
): void {
  const path = req.url?.split('?')[0] ?? '';
  const isLargeBodyRoute = LARGE_BODY_ROUTES.some(
    (route) => route.method === req.method && route.path.test(path),
  );

  if (isLargeBodyRoute && req.headers.authorization) {
    parseLargeJson(req, res, next);
    return;
  }

  next();
}
