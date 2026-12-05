import { type Type, VersioningType } from '@nestjs/common';
import { MODULE_PATH } from '@nestjs/common/constants';
import { HttpAdapterHost, Reflector } from '@nestjs/core';
import type { NestNodeApplication } from '@nestjs/platform-node';
import {
  DocumentBuilder,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { GlobalErrorExceptionFilter } from '@common/filters/global-error-exception/global-error-exception.filter';
import { PrismaInitializationExceptionFilter } from '@common/filters/prisma-initialization-exception/prisma-initialization-exception.filter';
import { largeBodyMiddleware } from '@common/middleware/large-body/large-body.middleware';
import { LowercaseFieldsPipe } from '@common/pipes/transforms/lowercase-fields/lowercase-fields.pipe';
import { TrimStringsPipe } from '@common/pipes/transforms/trim-string/trim-string.pipe';
import { createValidationPipe } from '@common/pipes/validation/global-validation/global-validation.pipe';
import { GlobalResponseInterceptor } from '@common/interceptors/global-response/global-response.interceptor';
import { LoggerAuthContextInterceptor } from '@common/interceptors/logger-auth-context/logger-auth-context.interceptor';
import { ADMIN_MODULES, ADMIN_PATH } from '@domains/admin/admin.module';
import { ACCOUNT_MODULES, GLOBAL_MODULES } from '@domains/global/global.module';
import { GuestModule } from '@domains/guest/guest.module';
import { PUBLIC_MODULES } from '@domains/public/public.module';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';
import { Constants } from '@utils/constants/constants';
import { isAllowedOrigin } from '@utils/cors/allowedOrigins';

export interface SetupOptions {
  /** Modules whose routes also go in the app document: the e2e tests' probes. */
  extraAppDocModules?: Type<unknown>[];
}

/**
 * The URL shape: the `api` prefix and `/v1` versioning. It decides every route's
 * path and its OpenAPI operation id (Nest adds the version to it), so a document
 * built without it, as `npm run docs:export` does, would describe different
 * routes from the ones the API serves. `buildApiDocuments` applies it itself.
 */
export function applyRouting(app: NestNodeApplication): void {
  // Known trade-off, to revisit after the last milestone: the adapter answers
  // paths outside this prefix itself, in plain text with the path echoed, and
  // misses our filter. Guest pages stay under it until then.
  app.setGlobalPrefix('api', {
    exclude: ['i/*', 'r/*', 'h/*', 'preview/*', 'assets/*'],
  });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
}

/** Everything that shapes HTTP behaviour, shared by `main.ts` and the e2e tests. */
export function setupApp(
  app: NestNodeApplication,
  options: SetupOptions = {},
): void {
  const adapterHost = app.get(HttpAdapterHost);
  const { production } = app.get(CustomConfigService).env;

  app.useLogger(app.get(LoggerService));
  applyRouting(app);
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

  if (!production) setupApiDocs(app, options);
}

interface ApiDocument {
  path: string;
  title: string;
  description: string;
  modules: Type<unknown>[];
  /** Signed-in routes: adds the bearer scheme and requires it by default. */
  signedIn: boolean;
}

/**
 * One OpenAPI document per client, so each generates an SDK with only the
 * routes it may call (the `of-backend` set-up): the couple's apps, the admin
 * portal, and the guest invite (a separately hosted front end, say Next.js).
 * Sign-in and account routes are in both signed-in documents. Served outside production only; `npm run docs:export` writes them as files.
 */
export const API_DOCUMENTS: ApiDocument[] = [
  {
    path: 'api-docs',
    title: `${Constants.APP_NAME} API`,
    description:
      'For the couple’s apps (Expo and Angular): accounts, weddings, invitations, the guest book, the dashboard, hosts and helpers.',
    modules: [...GLOBAL_MODULES, ...PUBLIC_MODULES],
    signedIn: true,
  },
  {
    path: 'admin-api-docs',
    title: `${Constants.APP_NAME} Admin API`,
    description: `For the admin portal: ${Constants.APP_NAME} Admin sign-in (password, then an authenticator code), the platform admin routes, the account (/me) and health. Guide: docs/ADMIN-API.md.`,
    modules: [...ADMIN_MODULES, ...ACCOUNT_MODULES],
    signedIn: true,
  },
  {
    path: 'guest-api-docs',
    title: `${Constants.APP_NAME} Guest API`,
    description:
      'For the guest invite: page data as JSON, replies, the opened beacon, unlocking a code and song search. No account; personal and edit links carry their own token. The server-rendered pages (/i/…) aren’t listed: they’re HTML.',
    modules: [GuestModule],
    signedIn: false,
  },
];

/** One OpenAPI document, built from its module list only. */
function buildApiDocument(
  app: NestNodeApplication,
  doc: ApiDocument,
  options: SetupOptions,
): OpenAPIObject {
  const builder = new DocumentBuilder()
    .setTitle(doc.title)
    .setDescription(doc.description)
    .setVersion('1.0');
  if (doc.signedIn) {
    builder
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Enter JWT token',
        },
        'access-token',
      )
      .addSecurityRequirements('access-token');
  }
  const extra =
    doc.path === 'api-docs' ? (options.extraAppDocModules ?? []) : [];
  // Only the listed modules' own controllers: no deep scan, since a module
  // that imports another (guest → invitations) would pull its routes in.
  const document = SwaggerModule.createDocument(app, builder.build(), {
    include: [...doc.modules, ...extra],
  });
  applyRouteSecurity(document);
  return document;
}

/**
 * Every document, without serving any: for `npm run docs:export`, which builds
 * them from a Nest app in preview mode (no database or Redis needed).
 */
export function buildApiDocuments(
  app: NestNodeApplication,
  options: SetupOptions = {},
): Array<{ path: string; document: OpenAPIObject }> {
  applyRouting(app);
  // `RouterModule` records the `admin` prefix when its providers are created,
  // which a preview-mode app never does, so the admin routes would lose
  // `/admin`. Swagger falls back to this unsuffixed key.
  for (const module of ADMIN_MODULES) {
    Reflect.defineMetadata(MODULE_PATH, ADMIN_PATH, module);
  }
  return API_DOCUMENTS.map((doc) => ({
    path: doc.path,
    document: buildApiDocument(app, doc, options),
  }));
}

function setupApiDocs(app: NestNodeApplication, options: SetupOptions): void {
  for (const doc of API_DOCUMENTS) {
    SwaggerModule.setup(doc.path, app, buildApiDocument(app, doc, options), {
      jsonDocumentUrl: `${doc.path}/swagger/api-json`,
      swaggerOptions: { persistAuthorization: true },
    });
  }
}

/**
 * The document asks for a token on every route by default. Routes marked
 * `@IsPublic()` or `@OptionalAuth()` say otherwise on their own, so generated
 * SDKs know which calls need one: none (`security: []`), or one that may be
 * sent (`{}` means "no token" is also fine).
 */
function applyRouteSecurity(document: OpenAPIObject): void {
  for (const path of Object.values(document.paths)) {
    for (const operation of Object.values(path) as Record<string, unknown>[]) {
      if (typeof operation !== 'object' || !operation) continue;
      const auth = operation['x-auth'];
      if (!auth) continue;
      delete operation['x-auth'];
      operation['security'] =
        auth === 'optional' ? [{}, { 'access-token': [] }] : [];
    }
  }
}
