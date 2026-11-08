import { ServiceUnavailableException } from '@nestjs/common';

/** What callers see when a Redis-backed check can't run. Never fail open. */
export const redisUnavailable = () =>
  new ServiceUnavailableException({
    code: 'SERVICE_UNAVAILABLE',
    message: "We're having trouble on our side. Try again in a moment.",
  });
