import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { ApiError, ApiErrorResponse } from '@utils/types/api-error.type';

const FALLBACK_MESSAGE =
  'Something went wrong on our side. Try again in a moment.';

const NOT_FOUND_MESSAGE =
  "We couldn't find that. Check the link and try again.";

const TOO_LARGE_MESSAGE =
  "That's too much to send at once. Send less and try again.";

const TOO_MANY_REQUESTS_MESSAGE =
  'That was a lot of tries. Wait a minute and try again.';

function isApiError(value: unknown): value is ApiError {
  const candidate = value as Partial<ApiError> | null;
  return (
    typeof candidate === 'object' &&
    typeof candidate?.code === 'string' &&
    typeof candidate?.message === 'string'
  );
}

function clientMessage(response: string | object): string | undefined {
  const raw =
    typeof response === 'string'
      ? response
      : (response as { message?: unknown }).message;
  const message = Array.isArray(raw) ? raw[0] : raw;
  return typeof message === 'string' ? message : undefined;
}

export function toApiError(exception: unknown): {
  status: number;
  body: ApiError;
} {
  if (!(exception instanceof HttpException)) {
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { code: 'INTERNAL_SERVER_ERROR', message: FALLBACK_MESSAGE },
    };
  }

  const status = exception.getStatus();
  const response = exception.getResponse();

  if (isApiError(response)) {
    const {
      code,
      message,
      field,
      blockers,
      removedReplies,
      canAddPhone,
      sentTo,
      retryAfter,
      until,
      required,
      storeUrl,
    } = response;
    return {
      status,
      body: {
        code,
        message,
        ...(field && { field }),
        ...(Array.isArray(blockers) && { blockers }),
        ...(Array.isArray(removedReplies) && { removedReplies }),
        ...(canAddPhone === true && { canAddPhone }),
        ...(sentTo && typeof sentTo === 'object' && { sentTo }),
        ...(typeof retryAfter === 'number' && { retryAfter }),
        ...(typeof until === 'string' && { until }),
        ...(typeof required === 'string' && { required }),
        ...(typeof storeUrl === 'string' && { storeUrl }),
      },
    };
  }

  const code = HttpStatus[status] ?? 'ERROR';

  // Details on an uncoded 5xx are internal, such as Terminus's dependency report.
  if (status >= 500)
    return { status, body: { code, message: FALLBACK_MESSAGE } };

  if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
    return { status, body: { code, message: TOO_LARGE_MESSAGE } };
  }

  if (status === HttpStatus.TOO_MANY_REQUESTS) {
    return { status, body: { code, message: TOO_MANY_REQUESTS_MESSAGE } };
  }

  // Nest's default 404 echoes the path, which can hold a guest token.
  if (status === HttpStatus.NOT_FOUND) {
    const message = clientMessage(response);
    return {
      status,
      body: {
        code,
        message:
          !message || /^Cannot [A-Z]+ /.test(message)
            ? NOT_FOUND_MESSAGE
            : message,
      },
    };
  }

  return {
    status,
    body: { code, message: clientMessage(response) ?? FALLBACK_MESSAGE },
  };
}

@Catch()
export class GlobalErrorExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalErrorExceptionFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { status, body } = toApiError(exception);

    if (status >= 500) {
      this.logger.error(
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const response: ApiErrorResponse = {
      success: false,
      statusCode: status,
      ...body,
    };

    const reply = host.switchToHttp().getResponse();
    if (status === HttpStatus.TOO_MANY_REQUESTS && body.retryAfter) {
      this.adapterHost.httpAdapter.setHeader(
        reply,
        'Retry-After',
        String(body.retryAfter),
      );
    }

    this.adapterHost.httpAdapter.reply(reply, response, status);
  }
}
