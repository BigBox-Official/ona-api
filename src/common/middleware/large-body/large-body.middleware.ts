import type { IncomingMessage, ServerResponse } from 'node:http';
import { json, raw } from '@nestjs/platform-node/body-parser/body-parser';
import { Constants } from '@utils/constants/constants';

/** The only routes that accept more than the app-wide body limit. */
const LARGE_BODY_ROUTES = [
  {
    method: 'POST',
    path: /^\/api\/v1\/weddings\/[^/]+\/parties\/import(?:\/check)?\/?$/,
  },
];

const parseLargeJson = json({ limit: Constants.LARGE_BODY_LIMIT });

/**
 * Photo uploads are the image's own bytes (`Content-Type: image/jpeg` or
 * `image/png`), not JSON or multipart, so no upload library is needed. Any
 * other type is left unread and the route answers 415.
 */
const PHOTO_ROUTE = {
  method: 'PUT',
  path: /^\/api\/v1\/weddings\/[^/]+\/keepsakes\/photo\/?$/,
};
const parsePhoto = raw({
  limit: Constants.PHOTO_BODY_LIMIT,
  type: ['image/jpeg', 'image/png'],
});

/**
 * Paystack's webhook signature covers the exact bytes it sent, and the stores'
 * notifications are verified from theirs, so these are read raw (the handler
 * parses the JSON itself, after the check). No token needed: the signature
 * is the credential. The normal body limit applies.
 */
const NOTIFICATION_ROUTE = {
  method: 'POST',
  path: /^\/api\/v1\/payments\/(?:paystack\/webhook|flutterwave\/webhook|store\/(?:apple|google)\/notifications)\/?$/,
};
const parseNotification = raw({
  limit: Constants.DEFAULT_BODY_LIMIT,
  type: () => true,
});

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

  if (
    req.method === PHOTO_ROUTE.method &&
    PHOTO_ROUTE.path.test(path) &&
    req.headers.authorization
  ) {
    parsePhoto(req, res, next);
    return;
  }

  if (
    req.method === NOTIFICATION_ROUTE.method &&
    NOTIFICATION_ROUTE.path.test(path)
  ) {
    parseNotification(req, res, next);
    return;
  }

  if (isLargeBodyRoute && req.headers.authorization) {
    parseLargeJson(req, res, next);
    return;
  }

  next();
}
