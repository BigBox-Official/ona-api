import { INestApplication, Type } from '@nestjs/common';
import { NestNodeApplication, NodeAdapter } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type CryptoKey,
} from 'jose';
import request from 'supertest';
import { AdminCredentialsService } from '../../src/domains/admin/auth/admin-credentials.service';
import { hashPassword } from '../../src/domains/admin/auth/utils/password-hash';
import {
  currentStep,
  newTotpSecret,
  totpCode,
} from '../../src/domains/admin/auth/utils/totp';
import { AppModule } from '../../src/app.module';
import { setupApp } from '../../src/app.setup';
import { IDENTITY_JWKS } from '@domains/global/auth/services/identity-tokens.service';
import {
  type CatalogueSong,
  SongCatalogue,
} from '../../src/domains/guest/songs/providers/song-provider';
import { BankDirectory } from '../../src/domains/global/banks/providers/bank-directory';
import { StubBankDirectory } from '../../src/domains/global/banks/providers/stub.directory';
import { DatabaseService } from '../../src/shared/database/database.service';
import { JobsService } from '../../src/shared/jobs/jobs.service';
import {
  type PushMessage,
  type PushOutcome,
  PushProvider,
} from '../../src/shared/push/push.provider';
import { RedisService } from '../../src/shared/redis/redis.service';
import {
  EditLinkMessage,
  MessagingProvider,
  OtpMessage,
  PhoneChannel,
} from '../../src/shared/messaging/messaging.provider';

export class CapturingMessaging extends MessagingProvider {
  sent: OtpMessage[] = [];
  editLinks: EditLinkMessage[] = [];
  failNext = false;

  sendEditLink(message: EditLinkMessage): Promise<PhoneChannel> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new Error('Provider down'));
    }
    this.editLinks.push(message);
    return Promise.resolve('whatsapp');
  }

  /** The token in the last edit link sent to a phone. */
  lastEditToken(phone: string): string {
    const message = this.editLinks.filter((m) => m.phone === phone).at(-1);
    if (!message) throw new Error(`No edit link sent to ${phone}`);
    return message.url.split('/').at(-1) as string;
  }

  sendOtp(message: OtpMessage): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new Error('Provider down'));
    }
    this.sent.push(message);
    return Promise.resolve();
  }

  lastCode(phone: string): string {
    const message = this.sent.filter((sent) => sent.phone === phone).at(-1);
    if (!message) throw new Error(`No code sent to ${phone}`);
    return message.code;
  }
}

/** A song catalogue that never leaves the test: no calls to iTunes. */
export class FakeSongCatalogue extends SongCatalogue {
  readonly name = 'itunes' as const;
  songs: CatalogueSong[] = [];
  searches: string[] = [];
  failNext = false;

  search(term: string): Promise<CatalogueSong[]> {
    this.searches.push(term);
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new Error('Catalogue down'));
    }
    const words = term.split(/\s+/);
    return Promise.resolve(
      this.songs.filter((song) => {
        const hay = `${song.title} ${song.artist}`
          .normalize('NFD')
          .replace(/\p{M}/gu, '')
          .toLowerCase();
        return words.every((word) => hay.includes(word));
      }),
    );
  }

  artworkUrl(providerId: string): Promise<string | null> {
    const song = this.songs.find((s) => s.providerId === providerId);
    return Promise.resolve(song?.artworkUrl ?? null);
  }

  isArtworkUrl(url: string): boolean {
    return url.startsWith('https://art.test/');
  }
}

/** Records pushes. Tokens in `gone` answer as uninstalled. */
export class CapturingPush extends PushProvider {
  sent: PushMessage[] = [];
  gone = new Set<string>();

  send(messages: PushMessage[]): Promise<PushOutcome[]> {
    this.sent.push(...messages);
    return Promise.resolve(
      messages.map((m) =>
        this.gone.has(m.to)
          ? { ok: false as const, unregistered: true }
          : { ok: true as const },
      ),
    );
  }

  unregistered(): Promise<string[]> {
    return Promise.resolve([]);
  }
}

/** Signs ID tokens with a real key, so tests exercise the real verification. */
export class FakeIdentityProvider {
  private constructor(
    private readonly privateKey: CryptoKey,
    readonly jwks: ReturnType<typeof createLocalJWKSet>,
  ) {}

  static async create(): Promise<FakeIdentityProvider> {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = { ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'test' };
    return new FakeIdentityProvider(
      privateKey,
      createLocalJWKSet({ keys: [jwk] }),
    );
  }

  sign(
    claims: Record<string, unknown>,
    options: { issuer: string; audience: string; expiresIn?: string },
  ): Promise<string> {
    return new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setIssuer(options.issuer)
      .setAudience(options.audience)
      .setIssuedAt()
      .setExpirationTime(options.expiresIn ?? '5m')
      .sign(this.privateKey);
  }
}

export interface TestContext {
  app: INestApplication;
  db: DatabaseService;
  redis: RedisService;
  messaging: CapturingMessaging;
  songs: FakeSongCatalogue;
  banks: StubBankDirectory;
  push: CapturingPush;
  jobs: JobsService;
  apple: FakeIdentityProvider;
  google: FakeIdentityProvider;
  http: () => ReturnType<typeof request>;
}

export async function createTestApp(
  controllers: Type<unknown>[] = [],
): Promise<TestContext> {
  const messaging = new CapturingMessaging();
  const songs = new FakeSongCatalogue();
  const banks = new StubBankDirectory();
  const push = new CapturingPush();
  const apple = await FakeIdentityProvider.create();
  const google = await FakeIdentityProvider.create();

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers,
  })
    .overrideProvider(MessagingProvider)
    .useValue(messaging)
    .overrideProvider(SongCatalogue)
    .useValue(songs)
    .overrideProvider(BankDirectory)
    .useValue(banks)
    .overrideProvider(PushProvider)
    .useValue(push)
    .overrideProvider(IDENTITY_JWKS)
    .useValue({ apple: apple.jwks, google: google.jwks })
    .compile();

  const app = moduleRef.createNestApplication<NestNodeApplication>(
    new NodeAdapter(),
    { logger: false },
  );
  setupApp(app);
  app.useLogger(false);
  await app.init();

  return {
    app,
    db: app.get(DatabaseService),
    redis: app.get(RedisService),
    messaging,
    songs,
    banks,
    push,
    jobs: app.get(JobsService),
    apple,
    google,
    http: () => request(app.getHttpServer()),
  };
}

/** Empties the test database and the test Redis database (rate limits, denylist). */
export async function clearDatabase(
  db: DatabaseService,
  redis: RedisService,
): Promise<void> {
  // Users cascade to their weddings, and weddings to everything under them.
  await db.$executeRaw`TRUNCATE users, otp_challenges, music_tracks, payment_currencies, transactions, notices, app_versions, maintenance, contact_messages CASCADE`;
  await redis.flushdb();
}

export interface SignedIn {
  access: string;
  userId: string;
  auth: { Authorization: string };
}

/** Signs in with a phone code through the API, as the app would. */
export async function signInWithPhone(
  ctx: TestContext,
  phone: string,
): Promise<SignedIn> {
  await ctx
    .http()
    .post('/api/v1/auth/phone/start')
    .send({ phone, purpose: 'signup' })
    .expect(204);
  const res = await ctx
    .http()
    .post('/api/v1/auth/phone/verify')
    .send({
      phone,
      code: ctx.messaging.lastCode(phone),
      purpose: 'signup',
      platform: 'ios',
    })
    .expect(200);
  const { access, user } = res.body.data as {
    access: string;
    user: { id: string };
  };
  return {
    access,
    userId: user.id,
    auth: { Authorization: `Bearer ${access}` },
  };
}

/** Signs in again after deleting the account, then restores it on purpose. */
export async function signInAndRestore(
  ctx: TestContext,
  phone: string,
): Promise<SignedIn> {
  const pending = await signInWithPhone(ctx, phone);
  const res = await ctx
    .http()
    .post('/api/v1/me/restore')
    .set(pending.auth)
    .expect(200);
  const { access } = res.body.data as { access: string };
  return {
    access,
    userId: pending.userId,
    auth: { Authorization: `Bearer ${access}` },
  };
}

export const ADMIN_TEST_PASSWORD = 'correct-horse-battery-staple-42';

export interface SignedInAdmin extends SignedIn {
  refresh: string;
  sessionId: string;
  totpSecret: string;
}

/**
 * The current code for an admin's authenticator. Clears the replay guard
 * first, so a test can sign the same admin in twice within 30 seconds.
 */
export async function currentAdminCode(
  ctx: TestContext,
  userId: string,
  secret: string,
): Promise<string> {
  await ctx.db.adminCredential.update({
    where: { userId },
    data: { totpLastStep: null },
  });
  return totpCode(secret, currentStep());
}

/**
 * An admin with a password and two-step already set up, signed in to Ona Admin
 * through the API (password, then code). The account is made with a phone
 * code first, as an app user would be; the set-up is written directly, since
 * the first-time flow has its own tests.
 */
export async function signInAsAdmin(
  ctx: TestContext,
  phone: string,
): Promise<SignedInAdmin> {
  const app = await signInWithPhone(ctx, phone);
  const credentials = ctx.app.get(AdminCredentialsService);
  const existing = await ctx.db.adminCredential.findUnique({
    where: { userId: app.userId },
  });
  let totpSecret = existing?.totpSecret
    ? credentials.open(existing.totpSecret)
    : '';
  if (!totpSecret) {
    totpSecret = newTotpSecret();
    await ctx.db.user.update({
      where: { id: app.userId },
      data: { role: 'ADMIN' },
    });
    await ctx.db.adminCredential.upsert({
      where: { userId: app.userId },
      create: {
        userId: app.userId,
        passwordHash: await hashPassword(ADMIN_TEST_PASSWORD),
        temporary: false,
        totpSecret: credentials.seal(totpSecret),
        totpEnabledAt: new Date(),
      },
      update: {},
    });
  }

  const start = await ctx
    .http()
    .post('/api/v1/admin/auth/sign-in')
    .send({ identifier: phone, password: ADMIN_TEST_PASSWORD })
    .expect(200);
  const res = await ctx
    .http()
    .post('/api/v1/admin/auth/sign-in/totp')
    .send({
      challengeToken: start.body.data.challengeToken,
      code: await currentAdminCode(ctx, app.userId, totpSecret),
    })
    .expect(200);
  const { access, refresh } = res.body.data as {
    access: string;
    refresh: string;
  };
  return {
    access,
    refresh,
    sessionId: refresh.split('.')[0],
    userId: app.userId,
    auth: { Authorization: `Bearer ${access}` },
    totpSecret,
  };
}
