import {
  Body,
  Controller,
  Get,
  INestApplication,
  Module,
  NotFoundException,
  Post,
  StreamableFile,
} from '@nestjs/common';
import { NestNodeApplication, NodeAdapter } from '@nestjs/platform-node';
import { NestFactory } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsOptional, IsString, ValidateNested } from 'class-validator';
import { Prisma } from '@prisma-generated/client';
import { ApiDoc } from '../src/common/decorators/api/api.decorator';
import { ExposeSwagger } from '../src/common/decorators/expose-swagger/expose-swagger.decorator';
import { PickType } from '../src/common/decorators/expose-swagger/mapped-types.util';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { RawResponse } from '../src/common/decorators/raw-response/raw-response.decorator';
import { AppModule } from '../src/app.module';
import { buildApiDocuments, setupApp } from '../src/app.setup';
import { sanitizeToClass } from '../src/utils/functions/serialization';
import { CustomConfigService } from '../src/shared/config/config.service';
import { EmailService } from '../src/shared/email/email.service';
import { isUntracedPath } from '../src/config/observe.config';

class MemberDto {
  @IsString({ message: 'Add a name for each guest.' })
  name!: string;
}

@ExposeSwagger()
class GuestDto {
  @ApiProperty()
  @IsString({ message: 'Include your country code, like +234.' })
  phone!: string;

  @ApiPropertyOptional({ type: [MemberDto] })
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => MemberDto)
  members?: MemberDto[];
}

class GuestPhoneDto extends PickType(GuestDto, ['phone']) {}

@IsPublic()
@Controller('probe')
class ProbeController {
  @Post('validated')
  validated(@Body() body: GuestDto) {
    return body;
  }

  @Get('raw-documented')
  @ApiDoc({ summary: 'A raw route', type: GuestDto, raw: true })
  rawDocumented() {
    return { phone: '+2348030000099' };
  }

  @Get('sanitized')
  sanitized() {
    return sanitizeToClass(GuestPhoneDto, {
      phone: '+2348030000099',
      token: 'secret-token',
    });
  }

  @Get('documented')
  @ApiDoc({ summary: 'A documented route', type: GuestDto, status: 202 })
  documented() {
    return { phone: '+2348030000099' };
  }

  @Get('page')
  @RawResponse()
  page() {
    return '<h1>Tolu & Marco</h1>';
  }

  @Get('export')
  download() {
    return new StreamableFile(Buffer.from('name,phone'));
  }

  @Get('list')
  list() {
    return { data: [1, 2], pagination: { limit: 2, hasNextPage: false } };
  }

  @Get('crash')
  crash() {
    throw new Error('secret internal detail');
  }

  @Get('database-down')
  databaseDown() {
    throw new Prisma.PrismaClientInitializationError('secret dsn', '7.0.0');
  }

  @Get('missing')
  missing() {
    throw new NotFoundException('That guest has been removed.');
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

describe('App (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, ProbeModule],
    }).compile();

    const nodeApp = moduleRef.createNestApplication<NestNodeApplication>(
      new NodeAdapter(),
      { logger: false },
    );
    setupApp(nodeApp, { extraAppDocModules: [ProbeModule] });
    nodeApp.useLogger(false);
    await nodeApp.init();
    app = nodeApp;
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  describe('/api/health', () => {
    it('reports the database as up, outside the /v1 version', async () => {
      const res = await http().get('/api/health').expect(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.info.database.status).toBe('up');
    });
  });

  describe('/api-docs', () => {
    it('serves Swagger UI', async () => {
      const res = await http().get('/api-docs/').expect(200);
      expect(res.text).toContain('swagger');
    });

    it('serves an OpenAPI document that includes the routes', async () => {
      const res = await http().get('/api-docs/swagger/api-json').expect(200);
      expect(res.body.paths).toHaveProperty('/api/health');
      expect(res.body.paths).toHaveProperty('/api/v1/probe/validated');
    });

    it('applies the access-token scheme to every route', async () => {
      const res = await http().get('/api-docs/swagger/api-json').expect(200);
      expect(res.body.components.securitySchemes).toHaveProperty(
        'access-token',
      );
      expect(res.body.security).toEqual([{ 'access-token': [] }]);
    });

    it('serves no Swagger in production, though the export still builds the documents', async () => {
      const module = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      const prod = module.createNestApplication<NestNodeApplication>(
        new NodeAdapter(),
        { logger: false },
      );
      // setupApp reads the flag once, here. Put it back before init: the rest of
      // production start-up (a real email provider and so on) isn't under test.
      const env = prod.get(CustomConfigService).env;
      Object.assign(env, { production: true });
      setupApp(prod);
      Object.assign(env, { production: false });
      prod.useLogger(false);
      await prod.init();
      try {
        const server = request(prod.getHttpServer());
        await server.get('/api/health').expect(200);
        for (const doc of ['api-docs', 'admin-api-docs', 'guest-api-docs']) {
          await server.get(`/${doc}/swagger/api-json`).expect(404);
          await server.get(`/${doc}/`).expect(404);
        }
        expect(buildApiDocuments(prod)).toHaveLength(3);
      } finally {
        await prod.close();
      }
    });

    it('exports the same documents the running API serves', async () => {
      // `npm run docs:export` builds them from a bare app that never ran
      // setupApp, so the export must not depend on anything setupApp did first
      // (it once lacked the /api/v1 prefix, and so did its operation ids).
      const bare = (
        await Test.createTestingModule({ imports: [AppModule] }).compile()
      ).createNestApplication<NestNodeApplication>(new NodeAdapter(), {
        logger: false,
      });
      const built = buildApiDocuments(bare);
      await bare.close();
      for (const doc of ['admin-api-docs', 'guest-api-docs']) {
        const served = await http().get(`/${doc}/swagger/api-json`);
        const exported = built.find(({ path }) => path === doc)?.document;
        expect(JSON.parse(JSON.stringify(exported))).toEqual(served.body);
      }
      const guest = built.find(({ path }) => path === 'guest-api-docs')!;
      expect(Object.keys(guest.document.paths)).toContain(
        '/api/v1/public/pages/open/{weddingSlug}/{invitationSlug}',
      );
    });

    it('keeps /admin on the admin routes when exported in preview mode', async () => {
      // Preview mode (what `npm run docs:export` uses) creates no providers, so
      // RouterModule never records the `admin` prefix by itself.
      const preview = await NestFactory.create<NestNodeApplication>(
        AppModule,
        new NodeAdapter(),
        { preview: true, logger: false },
      );
      const built = buildApiDocuments(preview);
      await preview.close();
      const admin = built.find(({ path }) => path === 'admin-api-docs')!;
      const paths = Object.keys(admin.document.paths);
      expect(paths).toContain('/api/v1/admin/stats');
      expect(paths).toContain('/api/v1/admin/auth/sign-in');
      expect(paths).not.toContain('/api/v1/stats');
      expect(paths).not.toContain('/api/v1/users');
    });

    it('documents the guest pages, their errors and the artwork image', async () => {
      const { body } = await http().get('/guest-api-docs/swagger/api-json');
      const page =
        body.paths['/api/v1/public/pages/open/{weddingSlug}/{invitationSlug}']
          .get;
      const ok = JSON.stringify(page.responses['200']);
      expect(ok).toContain('GuestPageEntity');
      expect(ok).toContain('GuestPageMovedEntity');
      expect(
        page.responses['404'].content['application/json'].schema,
      ).toBeDefined();
      expect(JSON.stringify(page.responses['404'])).toContain('NOT_FOUND');

      // Optional inputs: the open link's code and the unlock cookie.
      const required = Object.fromEntries(
        page.parameters.map((p: { name: string; required: boolean }) => [
          p.name,
          p.required,
        ]),
      );
      expect(required).toMatchObject({ l: false, cookie: false });
      const rsvpCookie = body.paths['/api/v1/public/rsvp'].post.parameters.find(
        (p: { name: string }) => p.name === 'cookie',
      );
      expect(rsvpCookie.required).toBe(false);

      const schemas = body.components.schemas;
      expect(schemas.GuestInvitationContentEntity.required.sort()).toEqual([
        'rsvp',
        'thanks',
      ]);
      expect(schemas.GuestPageEventEntity.properties.startsAt.type).toBe(
        'integer',
      );

      const reply = body.paths['/api/v1/public/rsvp'].post;
      expect(JSON.stringify(reply.responses['409'])).toContain(
        'ALREADY_REPLIED',
      );
      expect(JSON.stringify(reply.responses['409'])).toContain('RSVP_CLOSED');
      expect(JSON.stringify(reply.responses['429'])).toContain(
        'TOO_MANY_REQUESTS',
      );

      const card = body.paths['/api/v1/public/helpers/{token}/card'].get;
      expect(JSON.stringify(card.responses['200'])).toContain(
        'HelperInviteCardEntity',
      );
      const cardSchema = JSON.stringify(
        body.components.schemas.HelperInviteCardEntity,
      );
      expect(cardSchema).not.toMatch(/phone|role|rules|invitedBy/);

      const artwork =
        body.paths['/api/v1/songs/artwork/{provider}/{providerId}'].get;
      expect(artwork.responses['200'].content['image/jpeg']).toBeDefined();
      expect(artwork.responses['200'].headers['Cache-Control']).toBeDefined();
    });

    it('resolves every schema reference in each document', async () => {
      for (const doc of ['api-docs', 'admin-api-docs', 'guest-api-docs']) {
        const { body } = await http().get(`/${doc}/swagger/api-json`);
        const schemas = body.components.schemas as Record<string, unknown>;
        const refs: string[] = [];
        const walk = (node: unknown) => {
          if (Array.isArray(node)) return node.forEach(walk);
          if (!node || typeof node !== 'object') return;
          for (const [key, value] of Object.entries(node)) {
            if (key === '$ref') refs.push(String(value));
            else walk(value);
          }
        };
        walk(body);
        const broken = refs.filter(
          (ref) => !schemas[ref.replace('#/components/schemas/', '')],
        );
        expect(broken, doc).toEqual([]);

        // `string | null` reflects as Object, so a nullable field without an
        // explicit `type` comes out as an object. Only real JSON may be one
        // (a nullable reference is `object` + `allOf`, which is fine).
        const freeForm = ['BaseResponseDto.data', 'ActivityEntity.meta'];
        const untyped = Object.entries(schemas).flatMap(([name, schema]) =>
          Object.entries(
            ((schema as { properties?: object }).properties ?? {}) as Record<
              string,
              {
                type?: string;
                properties?: object;
                additionalProperties?: unknown;
                allOf?: unknown;
              }
            >,
          )
            .filter(
              ([, prop]) =>
                prop.type === 'object' &&
                !prop.properties &&
                !prop.additionalProperties &&
                !prop.allOf,
            )
            .map(([key]) => `${name}.${key}`)
            .filter((path) => !freeForm.includes(path)),
        );
        expect(untyped, doc).toEqual([]);
      }
      // Helpers that pass a type function (List, Section) are read lazily.
      const { body } = await http().get('/api-docs/swagger/api-json');
      const content = body.components.schemas.InvitationContentDto;
      expect(content.properties.where.$ref).toBe(
        '#/components/schemas/WhereSectionDto',
      );
      expect(body.components.schemas.DaySectionDto.properties.items).toEqual(
        expect.objectContaining({
          type: 'array',
          items: { $ref: '#/components/schemas/DayItemDto' },
        }),
      );
    });

    it('says which routes need a token: open routes ask for none, optional ones may send one', async () => {
      const { body } = await http()
        .get('/api-docs/swagger/api-json')
        .expect(200);
      const security = (path: string, method: string) =>
        body.paths[path][method].security;
      // Open: the wizard's bank list and the music library, before sign-up.
      expect(security('/api/v1/banks', 'get')).toEqual([]);
      expect(security('/api/v1/music', 'get')).toEqual([]);
      // Optional: a signed-in caller is known, anyone else still works.
      expect(security('/api/v1/banks/resolve', 'post')).toEqual([
        {},
        { 'access-token': [] },
      ]);
      // Everything else falls back to the document's default (a token).
      expect(security('/api/v1/weddings', 'get')).toBeUndefined();
      expect(body.security).toEqual([{ 'access-token': [] }]);
      // The marker itself never leaks into the document.
      expect(JSON.stringify(body)).not.toContain('x-auth');
    });

    it('keeps one document per client, each with only its own routes', async () => {
      const paths = async (doc: string) =>
        Object.keys(
          (await http().get(`/${doc}/swagger/api-json`).expect(200)).body
            .paths as object,
        );
      const appPaths = await paths('api-docs');
      const adminPaths = await paths('admin-api-docs');
      const guestPaths = await paths('guest-api-docs');
      const has = (list: string[], prefix: string) =>
        list.some((path) => path.startsWith(prefix));

      // The couple's apps: their routes and the account, nothing else.
      expect(appPaths).toContain('/api/v1/weddings');
      expect(appPaths).toContain('/api/v1/auth/refresh');
      expect(has(appPaths, '/api/v1/admin')).toBe(false);
      expect(has(appPaths, '/api/v1/public/rsvp')).toBe(false);
      expect(has(appPaths, '/api/v1/public/pages')).toBe(false);
      // A helper's invite landing is the web app's (helpers sign up there).
      expect(appPaths).toContain('/api/v1/public/helpers/{token}');

      // The admin portal: admin routes, its own sign-in and the account; no
      // app sign-in and no couple's routes.
      expect(adminPaths).toContain('/api/v1/admin/stats');
      expect(adminPaths).toContain('/api/v1/admin/auth/sign-in');
      expect(adminPaths).toContain('/api/v1/admin/auth/refresh');
      expect(adminPaths).toContain('/api/v1/me');
      expect(has(adminPaths, '/api/v1/auth/')).toBe(false);
      expect(has(appPaths, '/api/v1/admin/auth')).toBe(false);
      expect(adminPaths).not.toContain('/api/v1/weddings');
      expect(adminPaths).not.toContain('/api/v1/me/push-tokens');

      // The guest invite: guest routes only, and no sign-in anywhere.
      expect(guestPaths).toContain('/api/v1/public/rsvp');
      expect(guestPaths).toContain('/api/v1/songs/search');
      expect(has(guestPaths, '/api/v1/auth')).toBe(false);
      expect(has(guestPaths, '/api/v1/weddings')).toBe(false);
      expect(has(guestPaths, '/api/v1/invitations')).toBe(false);
      const guest = await http()
        .get('/guest-api-docs/swagger/api-json')
        .expect(200);
      expect(guest.body.security).toBeUndefined();
      expect(guest.body.components.securitySchemes).toBeUndefined();
    });

    it('serves the admin and guest Swagger UIs', async () => {
      await http().get('/admin-api-docs/').expect(200);
      await http().get('/guest-api-docs/').expect(200);
    });

    it('builds the request schema from the DTO', async () => {
      const res = await http().get('/api-docs/swagger/api-json').expect(200);
      const operation = res.body.paths['/api/v1/probe/validated'].post;
      expect(JSON.stringify(operation.requestBody)).toContain('GuestDto');
      expect(res.body.components.schemas.GuestDto.properties).toHaveProperty(
        'phone',
      );
    });
  });

  describe('response wrapper', () => {
    it('wraps results and reports the real status of a POST', async () => {
      const res = await http()
        .post('/api/v1/probe/validated?t=secret')
        .send({ phone: '+2348030000099' })
        .expect(201);
      expect(res.body).toMatchObject({
        success: true,
        statusCode: 201,
        message: 'Request Successful',
        path: '/api/v1/probe/validated',
        data: { phone: '+2348030000099' },
      });
      expect(res.body.timestamp).toEqual(expect.any(String));
    });

    it('reports a status set with ApiDoc', async () => {
      const res = await http().get('/api/v1/probe/documented').expect(202);
      expect(res.body.statusCode).toBe(202);
    });

    it('lifts pagination beside data', async () => {
      const res = await http().get('/api/v1/probe/list').expect(200);
      expect(res.body.data).toEqual([1, 2]);
      expect(res.body.pagination.limit).toBe(2);
    });

    it('leaves raw responses and file downloads alone', async () => {
      const page = await http().get('/api/v1/probe/page').expect(200);
      expect(page.text).toBe('<h1>Tolu & Marco</h1>');

      const file = await http().get('/api/v1/probe/export').expect(200);
      expect(file.body.toString()).toBe('name,phone');
    });
  });

  describe('input', () => {
    it('trims strings at any depth before validating', async () => {
      const res = await http()
        .post('/api/v1/probe/validated')
        .send({ phone: '  +2348030000099 ', members: [{ name: '  Ada ' }] })
        .expect(201);
      expect(res.body.data.phone).toBe('+2348030000099');
      expect(res.body.data.members[0].name).toBe('Ada');
    });
  });

  describe('body limits', () => {
    const IMPORT = '/api/v1/weddings/w1/parties/import';
    const ofSize = (bytes: number) => ({ rows: 'x'.repeat(bytes) });

    const expectTooLarge = (res: request.Response) => {
      expect(res.body).toEqual({
        success: false,
        statusCode: 413,
        code: 'PAYLOAD_TOO_LARGE',
        message: "That's too much to send at once. Send less and try again.",
      });
    };

    it('rejects a large body on ordinary routes', async () => {
      const res = await http()
        .post('/api/v1/probe/validated')
        .set('Authorization', 'Bearer token')
        .send(ofSize(200 * 1024))
        .expect(413);
      expectTooLarge(res);
    });

    it('rejects a large body on the import route without a token', async () => {
      const res = await http()
        .post(IMPORT)
        .send(ofSize(200 * 1024))
        .expect(413);
      expectTooLarge(res);
    });

    it('accepts a large body on the import route with a token', async () => {
      // 401 from the guard, which runs after parsing, shows the body got past the parser.
      await http()
        .post(`${IMPORT}?x=1`)
        .set('Authorization', 'Bearer token')
        .send(ofSize(1024 * 1024))
        .expect(401);
    });

    it('still caps the import route', async () => {
      const res = await http()
        .post(IMPORT)
        .set('Authorization', 'Bearer token')
        .send(ofSize(3 * 1024 * 1024))
        .expect(413);
      expectTooLarge(res);
    });

    it('applies the normal limit to other methods on the import path', async () => {
      await http()
        .put(IMPORT)
        .set('Authorization', 'Bearer token')
        .send(ofSize(200 * 1024))
        .expect(413);
    });
  });

  describe('DTO tooling', () => {
    it('sanitizeToClass keeps only fields a picked DTO exposes', async () => {
      const res = await http().get('/api/v1/probe/sanitized').expect(200);
      expect(res.body.data).toEqual({ phone: '+2348030000099' });
    });
  });

  describe('ApiDoc', () => {
    it('documents the summary, status and wrapped response', async () => {
      const res = await http().get('/api-docs/swagger/api-json').expect(200);
      const operation = res.body.paths['/api/v1/probe/documented'].get;
      expect(operation.summary).toBe('A documented route');
      const { allOf } =
        operation.responses['202'].content['application/json'].schema;
      expect(allOf[0].$ref).toContain('BaseResponseDto');
      expect(allOf[1].properties.data.$ref).toContain('GuestDto');
    });

    it('sends and documents a raw route without the wrapper', async () => {
      const route = await http()
        .get('/api/v1/probe/raw-documented')
        .expect(200);
      expect(route.body).toEqual({ phone: '+2348030000099' });

      const docs = await http().get('/api-docs/swagger/api-json').expect(200);
      const { schema } =
        docs.body.paths['/api/v1/probe/raw-documented'].get.responses['200']
          .content['application/json'];
      expect(schema.$ref).toContain('GuestDto');
      expect(schema.allOf).toBeUndefined();
    });

    it('sets the response status', async () => {
      await http().get('/api/v1/probe/documented').expect(202);
    });
  });

  describe('global modules', () => {
    it('resolves the shared services', () => {
      expect(app.get(EmailService)).toBeInstanceOf(EmailService);
    });
  });

  describe('admin', () => {
    it('puts every admin route behind AdminBaseController', async () => {
      const res = await http()
        .get('/admin-api-docs/swagger/api-json')
        .expect(200);
      const paths = res.body.paths as Record<
        string,
        Record<string, { tags?: string[]; security?: unknown[] }>
      >;
      const adminPaths = Object.keys(paths).filter((path) =>
        path.includes('/admin'),
      );
      expect(adminPaths.length).toBeGreaterThan(0);
      // Sign-in comes before there's a session, so it can't sit behind the
      // base class; everything else does.
      const signIn = /^\/api\/v1\/admin\/auth\/(sign-in|refresh|sign-out)/;
      for (const path of adminPaths) {
        expect(path.startsWith('/api/v1/admin/')).toBe(true);
        if (signIn.test(path)) {
          for (const operation of Object.values(paths[path])) {
            expect(operation.tags).toEqual(['Admin sign-in']);
          }
          continue;
        }
        // The tag and bearer auth come from the base class, with its guards.
        for (const operation of Object.values(paths[path])) {
          expect(operation.tags).toEqual(['Admin']);
          expect(operation.security).toEqual([{ 'access-token': [] }]);
        }
      }
      await http().get('/api/v1/admin/stats').expect(401);
    });
  });

  describe('telemetry', () => {
    it('never traces paths that carry a guest or helper credential', () => {
      for (const path of [
        '/api/i/tolu-marco/p/x7Kq9vB2mN4pR8sT1wY5zA3c',
        '/i/tolu-marco/p/x7Kq9vB2mN4pR8sT1wY5zA3c',
        '/api/i/tolu-marco/p/x7Kq9vB2mN4pR8sT1wY5zA3c?ref=wa',
        '/api/r/edit-token',
        '/api/h/helper-token',
        '/api/preview/inv-id?t=preview-token',
        '/r/edit-token',
        '/h/helper-token',
        '/preview/inv-id?t=preview-token',
        '/api/v1/public/rsvp/edit-token',
        '/api/v1/public/pages/personal/tolu-marco/x7Kq9vB2mN4pR8sT1wY5zA3c',
        '/api/v1/public/pages/edit/edit-token',
        '/api/v1/public/pages/preview/inv-id?t=preview-token',
        '/api/health',
      ]) {
        expect(isUntracedPath(path), path).toBe(true);
      }
      for (const path of [
        '/api/i/tolu-marco/trad',
        '/api/i/tolu-marco/trad?l=church',
        '/i/tolu-marco/trad',
        '/i/tolu-marco/trad?l=church',
        '/api/v1/weddings/w/parties',
        '/api/v1/public/opened',
        '/api/v1/public/pages/open/tolu-marco/trad',
      ]) {
        expect(isUntracedPath(path), path).toBe(false);
      }
    });
  });

  describe('error shape', () => {
    it('returns { code, message } for an unknown route, without the path', async () => {
      const res = await http().get('/api/i/secret-guest-token').expect(404);
      expect(res.body).toEqual({
        success: false,
        statusCode: 404,
        code: 'NOT_FOUND',
        message: "We couldn't find that. Check the link and try again.",
      });
    });

    it('keeps a message written for the client', async () => {
      const res = await http().get('/api/v1/probe/missing').expect(404);
      expect(res.body.message).toBe('That guest has been removed.');
    });

    it('returns { code, message, field } when validation fails', async () => {
      const res = await http()
        .post('/api/v1/probe/validated')
        .send({})
        .expect(422);
      expect(res.body).toEqual({
        success: false,
        statusCode: 422,
        code: 'VALIDATION_FAILED',
        message: 'Include your country code, like +234.',
        field: 'phone',
      });
    });

    it('gives the path of a nested failure', async () => {
      const res = await http()
        .post('/api/v1/probe/validated')
        .send({ phone: '+2348030000099', members: [{ name: 'Ada' }, {}] })
        .expect(422);
      expect(res.body.field).toBe('members.1.name');
      expect(res.body.message).toBe('Add a name for each guest.');
    });

    it('rejects properties the DTO does not declare', async () => {
      const res = await http()
        .post('/api/v1/probe/validated')
        .send({ phone: '+2348030000099', role: 'owner' })
        .expect(422);
      expect(res.body.field).toBe('role');
    });

    it('passes valid input through', async () => {
      await http()
        .post('/api/v1/probe/validated')
        .send({ phone: '+2348030000099' })
        .expect(201);
    });

    it('rejects malformed JSON with the same shape', async () => {
      const res = await http()
        .post('/api/v1/probe/validated')
        .set('Content-Type', 'application/json')
        .send('{"phone":')
        .expect(400);
      expect(res.body.code).toBe('BAD_REQUEST');
      expect(res.body.message).toEqual(expect.any(String));
    });

    it('never leaks an unexpected error', async () => {
      const res = await http().get('/api/v1/probe/crash').expect(500);
      expect(res.body.code).toBe('INTERNAL_SERVER_ERROR');
      expect(JSON.stringify(res.body)).not.toContain('secret');
    });

    it('returns 503 when Prisma cannot initialise, without details', async () => {
      const res = await http().get('/api/v1/probe/database-down').expect(503);
      expect(res.body).toMatchObject({
        success: false,
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE',
      });
      expect(JSON.stringify(res.body)).not.toContain('secret');
    });
  });
});
