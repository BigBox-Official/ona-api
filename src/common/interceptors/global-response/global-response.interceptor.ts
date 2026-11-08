import {
  CallHandler,
  ExecutionContext,
  HttpStatus,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { RAW_RESPONSE_KEY } from '@common/decorators/raw-response/raw-response.decorator';
import type { ApiResponse } from '@utils/types/response.type';

@Injectable()
export class GlobalResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const handler = context.getHandler();
    const isRaw = this.reflector.getAllAndOverride<boolean>(RAW_RESPONSE_KEY, [
      handler,
      context.getClass(),
    ]);

    if (isRaw) return next.handle();

    const { method, url } = context
      .switchToHttp()
      .getRequest<{ method: string; url: string }>();

    // Nest sets the status after interceptors run, so it can't be read from the
    // response here: work it out the same way Nest does.
    const statusCode =
      this.reflector.get<number | undefined>(HTTP_CODE_METADATA, handler) ??
      (method === 'POST' ? HttpStatus.CREATED : HttpStatus.OK);

    return next.handle().pipe(
      map((result: unknown): unknown => {
        if (result instanceof StreamableFile) return result;

        const isPaginated =
          typeof result === 'object' &&
          result !== null &&
          'pagination' in result &&
          'data' in result;

        return {
          success: true,
          statusCode,
          message: 'Request Successful',
          // Without the query string, which can hold a link code or preview token.
          path: url.split('?')[0],
          timestamp: new Date().toISOString(),
          ...(isPaginated ? result : { data: result }),
        } as ApiResponse;
      }),
    );
  }
}
