import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Prisma } from '@prisma-generated/client';
import type { ApiErrorResponse } from '@utils/types/api-error.type';

@Catch(Prisma.PrismaClientInitializationError)
export class PrismaInitializationExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(
    PrismaInitializationExceptionFilter.name,
  );

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(
    exception: Prisma.PrismaClientInitializationError,
    host: ArgumentsHost,
  ): void {
    this.logger.error(exception.message);

    const body: ApiErrorResponse = {
      success: false,
      statusCode: HttpStatus.SERVICE_UNAVAILABLE,
      code: 'SERVICE_UNAVAILABLE',
      message: "We can't reach our database right now. Try again in a moment.",
    };

    this.adapterHost.httpAdapter.reply(
      host.switchToHttp().getResponse(),
      body,
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }
}
