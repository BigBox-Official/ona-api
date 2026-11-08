import { VersioningType } from '@nestjs/common';
import { HttpAdapterHost, Reflector } from '@nestjs/core';
import type { NestNodeApplication } from '@nestjs/platform-node';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { GlobalErrorExceptionFilter } from '@common/filters/global-error-exception/global-error-exception.filter';
import { PrismaInitializationExceptionFilter } from '@common/filters/prisma-initialization-exception/prisma-initialization-exception.filter';
import { largeBodyMiddleware } from '@common/middleware/large-body/large-body.middleware';
import { LowercaseFieldsPipe } from '@common/pipes/transforms/lowercase-fields/lowercase-fields.pipe';
import { TrimStringsPipe } from '@common/pipes/transforms/trim-string/trim-string.pipe';
import { createValidationPipe } from '@common/pipes/validation/global-validation/global-validation.pipe';
import { GlobalResponseInterceptor } from '@common/interceptors/global-response/global-response.interceptor';
import { LoggerAuthContextInterceptor } from '@common/interceptors/logger-auth-context/logger-auth-context.interceptor';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';
import { Constants } from '@utils/constants/constants';
import { isAllowedOrigin } from '@utils/cors/allowedOrigins';

/** Everything that shapes HTTP behaviour, shared by `main.ts` and the e2e tests. */
export function setupApp(app: NestNodeApplication): void {
  const adapterHost = app.get(HttpAdapterHost);
  const { production } = app.get(CustomConfigService).env;

  app.useLogger(app.get(LoggerService));
  // Known trade-off, to revisit after the last milestone: the adapter answers
  // paths outside this prefix itself, in plain text with the path echoed, and
  // misses our filter. Guest pages stay under it until then.
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableCors({
    origin: (origin, callback) =>
      callback(null, isAllowedOrigin(origin, production)),
  });
  // Order matters: the large-body routes must be read before the app-wide parser.
  app.use(largeBodyMiddleware);
  app.useBodyParser('json', { limit: Constants.DEFAULT_BODY_LIMIT });
  app.useGlobalInterceptors(
    new GlobalResponseInterceptor(app.get(Reflector)),
    new LoggerAuthContextInterceptor(),
  );
  app.useGlobalPipes(
    new TrimStringsPipe(),
    new LowercaseFieldsPipe(),
    createValidationPipe(),
  );
  // Nest checks the last registered filter first, so the catch-all goes first.
  app.useGlobalFilters(
    new GlobalErrorExceptionFilter(adapterHost),
    new PrismaInitializationExceptionFilter(adapterHost),
  );
  app.enableShutdownHooks();

  if (!production) {
    const config = new DocumentBuilder()
      .setTitle('Ona API')
      .setVersion('1.0')
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Enter JWT token',
        },
        'access-token',
      )
      .addSecurityRequirements('access-token')
      .build();

    SwaggerModule.setup(
      'api-docs',
      app,
      SwaggerModule.createDocument(app, config),
      {
        jsonDocumentUrl: 'api-docs/swagger/api-json',
        swaggerOptions: { persistAuthorization: true },
      },
    );
  }
}
