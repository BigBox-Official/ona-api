import { Controller, Get } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { SignJWT } from 'jose';
import { CurrentUser } from '../src/common/decorators/current-user/current-user.decorator';
import { AdminBaseController } from '../src/domains/admin/admin-base.controller';
import { CustomConfigService } from '../src/shared/config/config.service';
import { EmailService } from '../src/shared/email/email.service';
import { RedisService } from '../src/shared/redis/redis.service';
import { UsersService } from '../src/domains/global/users/users.service';
import { Constants } from '../src/utils/constants/constants';
import { clearDatabase, createTestApp, TestContext } from './support/test-app';
import { TimeHelpers } from '@utils/functions/time-utils';

const PHONE = '+2348012345678';
const OTHER_PHONE = '+2348087654321';
const DEVICE = { platform: 'ios', deviceName: "Tolu's iPhone" };
// Tests here start new accounts; a plain sign-in would be refused (NO_ACCOUNT).
const SIGN_UP = { ...DEVICE, purpose: 'signup' };
const APPLE_ISSUER = 'https://appleid.apple.com';
const GOOGLE_ISSUER = 'https://accounts.google.com';

@Controller('probe-admin')
class ProbeAdminController extends AdminBaseController {
  @Get()
  dashboard(@CurrentUser('id') id: string) {
    return { id };
  }
}

describe('Auth (e2e)', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestApp([ProbeAdminController]);
    await clearDatabase(ctx.db, ctx.redis);
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  const startCode = (phone = PHONE, purpose = 'signin', token?: string) => {
    const req = ctx.http().post('/api/v1/auth/phone/start');
    if (token) void req.set(bearer(token));
    return req.send({ phone, purpose });
  };

  const signInPhone = async (phone = PHONE) => {
    await startCode(phone).expect(204);
    const res = await ctx
      .http()
      .post('/api/v1/auth/phone/verify')
      .send({
        phone,
        code: ctx.messaging.lastCode(phone),
        ...SIGN_UP,
      })
      .expect(200);
    return res.body.data as {
      access: string;
      refresh: string;
      user: { id: string };
      pendingDeletion: { purgeAt: string } | null;
    };
  };

  const appleToken = (
    claims: Record<string, unknown> = {},
    audience?: string,
  ) =>
    ctx.apple.sign(
      { sub: 'apple-user-1', ...claims },
      { issuer: APPLE_ISSUER, audience: audience ?? 'com.bigbox.ona' },
    );

  const googleToken = (claims: Record<string, unknown> = {}) =>
    ctx.google.sign(
      { sub: 'google-user-1', ...claims },
      { issuer: GOOGLE_ISSUER, audience: 'ona-google-web' },
    );

  describe('phone sign-in', () => {
    it('signs in with a code and creates one account', async () => {
      const first = await signInPhone();
      expect(first.user).toMatchObject({ phone: PHONE, role: 'USER' });
      expect(first.access).toEqual(expect.any(String));

      const second = await signInPhone();
      expect(second.user.id).toBe(first.user.id);
      expect(await ctx.db.user.count()).toBe(1);
    });

    it('normalises how people type a number', async () => {
      await ctx
        .http()
        .post('/api/v1/auth/phone/start')
        .send({ phone: '+234 801-234-5678', purpose: 'signin' })
        .expect(204);
      expect(ctx.messaging.sent[0].phone).toBe(PHONE);
    });

    it('asks for a country code', async () => {
      const res = await startCode('08012345678').expect(422);
      expect(res.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        field: 'phone',
        message: 'Include your country code, like +234, then your number.',
      });
    });

    it('never stores the code in plain text or exposes secrets', async () => {
      await startCode().expect(204);
      const code = ctx.messaging.lastCode(PHONE);
      const challenge = await ctx.db.otpChallenge.findFirstOrThrow();
      expect(challenge.codeHash).not.toContain(code);
      expect(challenge.codeHash).toHaveLength(64);

      const res = await startCode(OTHER_PHONE).expect(204);
      expect(res.text).toBe('');
    });

    const verify = (code: string, phone = PHONE) =>
      ctx
        .http()
        .post('/api/v1/auth/phone/verify')
        .send({ phone, code, ...SIGN_UP });

    const wrongCode = (code: string) =>
      code === '000000' ? '000001' : '000000';

    it('rejects a wrong code', async () => {
      await startCode();
      const res = await verify(wrongCode(ctx.messaging.lastCode(PHONE))).expect(
        401,
      );
      expect(res.body.code).toBe('INVALID_CODE');
    });

    it('rejects a code used for another number', async () => {
      await startCode();
      await verify(ctx.messaging.lastCode(PHONE), OTHER_PHONE).expect(401);
    });

    it('rejects a code that has been used', async () => {
      await startCode();
      const code = ctx.messaging.lastCode(PHONE);
      await verify(code).expect(200);
      await verify(code).expect(401);
    });

    it('rejects an expired code', async () => {
      await startCode();
      await ctx.db.otpChallenge.updateMany({
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await verify(ctx.messaging.lastCode(PHONE)).expect(401);
    });

    it('locks after 5 wrong tries, even for the right code', async () => {
      await startCode();
      const code = ctx.messaging.lastCode(PHONE);
      for (let i = 0; i < Constants.OTP_MAX_ATTEMPTS; i++) {
        await verify(wrongCode(code)).expect(401);
      }
      await verify(code).expect(401);
    });

    it('gives parallel guesses no extra tries', async () => {
      await startCode();
      const code = ctx.messaging.lastCode(PHONE);
      await Promise.all(
        Array.from({ length: 8 }, () => verify(wrongCode(code))),
      );
      const challenge = await ctx.db.otpChallenge.findFirstOrThrow();
      expect(challenge.attempts).toBe(Constants.OTP_MAX_ATTEMPTS);
    });

    it('lets only the newest code work', async () => {
      await startCode();
      const oldCode = ctx.messaging.lastCode(PHONE);
      await startCode();
      const newCode = ctx.messaging.lastCode(PHONE);
      if (oldCode !== newCode) await verify(oldCode).expect(401);
      await verify(newCode).expect(200);
    });

    it('limits sends per phone and address, even in a burst', async () => {
      const results = await Promise.all(
        Array.from(
          { length: Constants.OTP_MAX_SENDS_PER_PHONE_AND_IP_PER_HOUR + 3 },
          () => startCode(),
        ),
      );
      const statuses = results.map((res) => res.status);

      expect(statuses.filter((s) => s === 204)).toHaveLength(
        Constants.OTP_MAX_SENDS_PER_PHONE_AND_IP_PER_HOUR,
      );
      expect(statuses.filter((s) => s === 429)).toHaveLength(3);
      expect(ctx.messaging.sent).toHaveLength(
        Constants.OTP_MAX_SENDS_PER_PHONE_AND_IP_PER_HOUR,
      );
      const blocked = results.find((res) => res.status === 429);
      expect(blocked?.body.code).toBe('TOO_MANY_CODES');
    });

    it('limits sends per IP across different phones', async () => {
      const statuses: number[] = [];
      for (let i = 0; i < 21; i++) {
        const res = await startCode(
          `+23480100000${String(i).padStart(2, '0')}`,
        );
        statuses.push(res.status);
      }
      expect(statuses.filter((s) => s === 204)).toHaveLength(20);
      expect(statuses[20]).toBe(429);
    });

    it("doesn't charge a failed send against the limit", async () => {
      ctx.messaging.failNext = true;
      const res = await startCode().expect(503);
      expect(res.body.code).toBe('CODE_NOT_SENT');
      expect(await ctx.db.otpChallenge.count()).toBe(0);
    });

    describe('phone code limits', () => {
      const auth = () =>
        ctx.app.get(CustomConfigService).env.auth as {
          otpMinGapSeconds: number;
          otpMaxSendsPerHour: number;
        };

      it('makes a number wait between codes, with Retry-After', async () => {
        auth().otpMinGapSeconds = 30;
        await startCode().expect(204);
        const res = await startCode().expect(429);
        expect(res.body.code).toBe('TOO_MANY_CODES');
        expect(res.body.message).toMatch(
          /^Too many codes requested\. Try again in \d+ seconds?\.$/,
        );
        expect(res.body.retryAfter).toBeGreaterThan(0);
        expect(Number(res.headers['retry-after'])).toBe(res.body.retryAfter);
        expect(ctx.messaging.sent).toHaveLength(1);
      });

      it('gives the same answer for a number that has an account', async () => {
        await signInPhone(PHONE);
        auth().otpMinGapSeconds = 30;
        await startCode(PHONE).expect(204);
        const known = await startCode(PHONE).expect(429);
        await startCode(OTHER_PHONE).expect(204);
        const unknown = await startCode(OTHER_PHONE).expect(429);
        expect(known.body.message).toBe(unknown.body.message);
        expect(known.body.code).toBe(unknown.body.code);
      });

      it('limits one address to one number, apart from the per-number total', async () => {
        const statuses: number[] = [];
        for (let i = 0; i < 6; i++) statuses.push((await startCode()).status);
        expect(statuses.filter((s) => s === 204)).toHaveLength(
          Constants.OTP_MAX_SENDS_PER_PHONE_AND_IP_PER_HOUR,
        );
        expect(statuses[5]).toBe(429);
      });

      it('stops everything at the platform-wide hourly cap', async () => {
        auth().otpMaxSendsPerHour = 2;
        await startCode(PHONE).expect(204);
        await startCode(OTHER_PHONE).expect(204);
        const res = await startCode('+2348012345600').expect(429);
        expect(res.body.code).toBe('TOO_MANY_CODES');
        expect(res.body.retryAfter).toBeGreaterThan(0);
      });

      it('emails the alert addresses once at 70% and once at the cap', async () => {
        const config = ctx.app.get(CustomConfigService).env as unknown as {
          alerts: { emails: string[] };
        };
        config.alerts.emails = ['ops@example.com'];
        auth().otpMaxSendsPerHour = 10;
        const send = vi.spyOn(ctx.app.get(EmailService), 'send');

        for (let i = 0; i < 10; i++) {
          await startCode(`+23480100001${String(i).padStart(2, '0')}`);
        }
        await startCode('+2348010000199').expect(429);
        await startCode('+2348010000198').expect(429);
        await new Promise((resolve) => setImmediate(resolve));

        const subjects = send.mock.calls.map(([m]) => m.subject);
        expect(subjects).toEqual([
          '[Ona] Phone codes nearing the hourly cap',
          '[Ona] Phone codes paused',
        ]);
        expect(send.mock.calls.every(([m]) => m.to === 'ops@example.com')).toBe(
          true,
        );
        expect(JSON.stringify(send.mock.calls)).not.toContain('+234');
      });

      it('tells active admins when no alert address is set', async () => {
        const admin = await ctx.db.user.create({
          data: { email: 'boss@example.com', role: 'ADMIN' },
        });
        await ctx.db.user.create({
          data: {
            email: 'gone@example.com',
            role: 'ADMIN',
            suspendedAt: new Date(),
          },
        });
        auth().otpMaxSendsPerHour = 1;
        const send = vi.spyOn(ctx.app.get(EmailService), 'send');
        await startCode(PHONE).expect(204);
        await startCode(OTHER_PHONE).expect(429);
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(send.mock.calls.map(([m]) => m.to)).toEqual([
          admin.email,
          admin.email,
        ]);
      });

      it('never lets a failing alert break sign-in', async () => {
        auth().otpMaxSendsPerHour = 1;
        vi.spyOn(ctx.app.get(EmailService), 'send').mockRejectedValue(
          new Error('smtp down'),
        );
        await startCode(PHONE).expect(204);
        const res = await startCode(OTHER_PHONE).expect(429);
        expect(res.body.code).toBe('TOO_MANY_CODES');
      });

      it('gives a failed send back to every limit', async () => {
        auth().otpMinGapSeconds = 30;
        ctx.messaging.failNext = true;
        await startCode().expect(503);
        await startCode().expect(204);
      });

      it('refuses, never sends, when Redis is down', async () => {
        const redis = ctx.app.get(RedisService);
        const spy = vi.spyOn(redis, 'set').mockRejectedValue(new Error('down'));
        auth().otpMinGapSeconds = 30;
        const res = await startCode().expect(503);
        spy.mockRestore();
        expect(res.body.code).toBe('SERVICE_UNAVAILABLE');
        expect(ctx.messaging.sent).toHaveLength(0);
      });
    });

    it('deletes old challenges, which hold phone numbers', async () => {
      await startCode(OTHER_PHONE);
      await ctx.db.otpChallenge.updateMany({
        data: { createdAt: new Date(Date.now() - TimeHelpers.hoursToMs(25)) },
      });
      await startCode();
      const left = await ctx.db.otpChallenge.findMany();
      expect(left.map(({ phone }) => phone)).toEqual([PHONE]);
    });

    it('needs sign-in to request a change-phone code', async () => {
      await startCode(PHONE, 'change-phone').expect(401);
      expect(ctx.messaging.sent).toHaveLength(0);
    });

    it('only offers purposes that exist yet', async () => {
      await startCode(PHONE, 'contributor').expect(422);
    });
  });

  describe('one account per phone number', () => {
    const appleAccountWithPhone = async () => {
      const res = await ctx
        .http()
        .post('/api/v1/auth/apple')
        .send({ identityToken: await appleToken(), ...SIGN_UP })
        .expect(200);
      const { access } = res.body.data as { access: string };
      await startCode(PHONE, 'change-phone', access).expect(204);
      await ctx
        .http()
        .patch('/api/v1/me')
        .set(bearer(access))
        .send({ phone: PHONE, code: ctx.messaging.lastCode(PHONE) })
        .expect(200);
      return access;
    };

    it("turns away phone sign-in for a number on another account's profile", async () => {
      await appleAccountWithPhone();
      await startCode(PHONE).expect(204);
      const res = await ctx
        .http()
        .post('/api/v1/auth/phone/verify')
        .send({
          phone: PHONE,
          code: ctx.messaging.lastCode(PHONE),
          ...SIGN_UP,
        });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({
        code: 'ACCOUNT_EXISTS',
        message:
          'This phone number already has an Ona account. Sign in with Apple, then connect your phone number in your account settings.',
      });
      expect(await ctx.db.user.count()).toBe(1);
    });

    it("won't connect a number on another account's profile", async () => {
      await appleAccountWithPhone();
      const google = await ctx
        .http()
        .post('/api/v1/auth/google')
        .send({ idToken: await googleToken(), ...SIGN_UP })
        .expect(200);
      const { access } = google.body.data as { access: string };
      await startCode(PHONE, 'change-phone', access).expect(204);
      const res = await ctx
        .http()
        .post('/api/v1/me/identities/phone')
        .set(bearer(access))
        .send({ phone: PHONE, code: ctx.messaging.lastCode(PHONE) });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('IDENTITY_TAKEN');
    });
  });

  describe('device IDs', () => {
    const DEVICE_ID = '3f0c2a52-8a43-4c5e-9d2b-6f1e7a9b0c11';
    const verify = async (phone: string, deviceId?: unknown) => {
      await startCode(phone).expect(204);
      return ctx
        .http()
        .post('/api/v1/auth/phone/verify')
        .send({
          phone,
          code: ctx.messaging.lastCode(phone),
          ...SIGN_UP,
          deviceId,
        });
    };

    it('replaces the old session when the same device signs in again', async () => {
      const first = (await verify(PHONE, DEVICE_ID)).body.data;
      const second = (await verify(PHONE, DEVICE_ID)).body.data;

      await ctx.http().get('/api/v1/me').set(bearer(first.access)).expect(401);
      await ctx
        .http()
        .post('/api/v1/auth/refresh')
        .send({ refresh: first.refresh })
        .expect(401);
      await ctx.http().get('/api/v1/me').set(bearer(second.access)).expect(200);
      expect(await ctx.db.session.count({ where: { revokedAt: null } })).toBe(
        1,
      );
    });

    it("can't sign out another user with the same device ID", async () => {
      const victim = (await verify(OTHER_PHONE, DEVICE_ID)).body.data;
      await verify(PHONE, DEVICE_ID);
      await ctx.http().get('/api/v1/me').set(bearer(victim.access)).expect(200);
    });

    it('keeps separate sessions without a device ID', async () => {
      await verify(PHONE);
      await verify(PHONE);
      expect(await ctx.db.session.count({ where: { revokedAt: null } })).toBe(
        2,
      );
    });

    it('rejects a device ID that is not a UUID', async () => {
      const res = await verify(PHONE, 'my-phone');
      expect(res.status).toBe(422);
      expect(res.body.message).toBe('Send the device ID as a UUID.');
    });
  });

  describe('creating an account only on purpose', () => {
    const verifyPhone = async (
      phone: string,
      purpose?: string,
      startPurpose = 'signin',
    ) => {
      await startCode(phone, startPurpose).expect(204);
      return ctx
        .http()
        .post('/api/v1/auth/phone/verify')
        .send({
          phone,
          code: ctx.messaging.lastCode(phone),
          ...(purpose && { purpose }),
          ...DEVICE,
        });
    };

    const oauth = async (
      provider: 'apple' | 'google',
      claims: Record<string, unknown>,
      purpose?: string,
    ) =>
      ctx
        .http()
        .post(`/api/v1/auth/${provider}`)
        .send({
          ...(provider === 'apple'
            ? { identityToken: await appleToken(claims) }
            : { idToken: await googleToken(claims) }),
          ...(purpose && { purpose }),
          ...DEVICE,
        });

    it('refuses a plain phone sign-in to a number with no account, and uses the code up', async () => {
      const res = await verifyPhone(PHONE, 'signin').then((r) => r);
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({
        code: 'NO_ACCOUNT',
        message: "We couldn't find an Ona account for this number.",
      });
      expect(await ctx.db.user.count()).toBe(0);
      expect(await ctx.db.session.count()).toBe(0);

      // The same code can't be tried again as a sign-up.
      const again = await ctx
        .http()
        .post('/api/v1/auth/phone/verify')
        .send({
          phone: PHONE,
          code: ctx.messaging.lastCode(PHONE),
          purpose: 'signup',
          ...DEVICE,
        })
        .expect(401);
      expect(again.body.code).toBe('INVALID_CODE');
    });

    it('treats a missing purpose as a plain sign-in', async () => {
      const res = await verifyPhone(PHONE);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('NO_ACCOUNT');
      expect(await ctx.db.user.count()).toBe(0);
    });

    it('sends the same code for every purpose, so start reveals nothing', async () => {
      await signInPhone(PHONE);
      for (const purpose of ['signin', 'signup', 'invite']) {
        await startCode(PHONE, purpose).expect(204);
        await startCode(OTHER_PHONE, purpose).expect(204);
        await ctx.redis.flushdb();
      }
    });

    it.each(['signup', 'invite'])(
      'creates the account for %s',
      async (purpose) => {
        const res = await verifyPhone(PHONE, purpose, purpose);
        expect(res.status).toBe(200);
        expect(await ctx.db.user.count()).toBe(1);
      },
    );

    it('signs in to an existing account with any purpose', async () => {
      const first = await signInPhone(PHONE);
      for (const purpose of ['signin', 'signup', 'invite']) {
        await ctx.redis.flushdb();
        const res = await verifyPhone(PHONE, purpose);
        expect(res.status).toBe(200);
        expect(res.body.data.user.id).toBe(first.user.id);
      }
      expect(await ctx.db.user.count()).toBe(1);
    });

    it('rejects a purpose it does not know', async () => {
      const res = await verifyPhone(PHONE, 'register');
      expect(res.status).toBe(422);
      expect(res.body.field).toBe('purpose');
      expect(await ctx.db.user.count()).toBe(0);
    });

    it.each([
      ['apple', 'this Apple ID'],
      ['google', 'this Google account'],
    ] as const)(
      'refuses a plain %s sign-in with no account',
      async (provider, what) => {
        for (const purpose of ['signin', undefined]) {
          const res = await oauth(
            provider,
            { sub: `${provider}-new` },
            purpose,
          );
          expect(res.status).toBe(404);
          expect(res.body).toMatchObject({
            code: 'NO_ACCOUNT',
            message: `We couldn't find an Ona account for ${what}.`,
          });
        }
        expect(await ctx.db.user.count()).toBe(0);
      },
    );

    it.each([
      ['apple', 'signup'],
      ['apple', 'invite'],
      ['google', 'signup'],
      ['google', 'invite'],
    ] as const)(
      'creates the account for %s with %s, then signs in plainly',
      async (provider, purpose) => {
        const claims = { sub: `${provider}-new` };
        const created = await oauth(provider, claims, purpose);
        expect(created.status).toBe(200);
        const again = await oauth(provider, claims, 'signin');
        expect(again.status).toBe(200);
        expect(again.body.data.user.id).toBe(created.body.data.user.id);
        expect(await ctx.db.user.count()).toBe(1);
      },
    );

    it('still names the way in when the email already has an account', async () => {
      const claims = { email: 'ada@example.com', email_verified: true };
      await oauth('google', { sub: 'g-ada', ...claims }, 'signup').then((r) =>
        expect(r.status).toBe(200),
      );
      const res = await oauth('apple', { sub: 'a-ada', ...claims }, 'signin');
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('ACCOUNT_EXISTS');
      expect(await ctx.db.user.count()).toBe(1);
    });

    it('keeps suspended accounts refused whatever the purpose', async () => {
      const first = await signInPhone(PHONE);
      await ctx.db.user.update({
        where: { id: first.user.id },
        data: { suspendedAt: new Date() },
      });
      await ctx.redis.flushdb();
      const res = await verifyPhone(PHONE, 'signup');
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('ACCOUNT_SUSPENDED');
    });
  });

  describe('Apple and Google sign-in', () => {
    const apple = async (identityToken: string, extra = {}) =>
      ctx
        .http()
        .post('/api/v1/auth/apple')
        .send({ identityToken, ...SIGN_UP, ...extra });

    it('signs in with Apple, keeping the name the client sent', async () => {
      const token = await appleToken({
        email: 'tolu@privaterelay.appleid.com',
        email_verified: 'true',
      });
      const res = await apple(token, { name: 'Tolu A' });
      expect(res.status).toBe(200);
      expect(res.body.data.user).toMatchObject({
        name: 'Tolu A',
        email: 'tolu@privaterelay.appleid.com',
      });
    });

    it('signs in with Google', async () => {
      const res = await ctx
        .http()
        .post('/api/v1/auth/google')
        .send({
          idToken: await googleToken({
            email: 'marco@example.com',
            email_verified: true,
            name: 'Marco',
          }),
          ...SIGN_UP,
        })
        .expect(200);
      expect(res.body.data.user).toMatchObject({
        name: 'Marco',
        email: 'marco@example.com',
      });
    });

    it('accepts any configured Google client ID', async () => {
      const idToken = await ctx.google.sign(
        { sub: 'g2' },
        { issuer: 'accounts.google.com', audience: 'ona-google-ios' },
      );
      await ctx
        .http()
        .post('/api/v1/auth/google')
        .send({ idToken, ...SIGN_UP })
        .expect(200);
    });

    it('ignores an unverified email', async () => {
      const res = await ctx
        .http()
        .post('/api/v1/auth/google')
        .send({
          idToken: await googleToken({
            email: 'victim@example.com',
            email_verified: false,
          }),
          ...SIGN_UP,
        })
        .expect(200);
      expect(res.body.data.user.email).toBeNull();
    });

    describe('an email that already has an account', () => {
      const email = { email: 'same@example.com', email_verified: 'true' };
      const google = async () =>
        ctx
          .http()
          .post('/api/v1/auth/google')
          .send({ idToken: await googleToken(email), ...SIGN_UP });
      const signUpApple = async () => {
        const res = await apple(await appleToken(email));
        expect(res.status).toBe(200);
        return res;
      };

      it('turns the new method away and says how to get in', async () => {
        await signUpApple();
        const res = await google();
        expect(res.status).toBe(409);
        expect(res.body).toMatchObject({
          code: 'ACCOUNT_EXISTS',
          message:
            'This email already has an Ona account. Sign in with Apple, then connect Google in your account settings.',
        });
        expect(await ctx.db.user.count()).toBe(1);
        expect(await ctx.db.authIdentity.count()).toBe(1);
      });

      it('signs in to that account once the method is connected', async () => {
        const first = await signUpApple();
        const { access, user } = first.body.data;
        await ctx
          .http()
          .post('/api/v1/me/identities/google')
          .set(bearer(access))
          .send({ idToken: await googleToken(email) })
          .expect(201);
        const res = await google();
        expect(res.status).toBe(200);
        expect(res.body.data.user.id).toBe(user.id);
      });

      it('still turns it away if the other sign-up lands mid-request', async () => {
        await signUpApple();
        // Hides the first account from the up-front check, as if it committed
        // just after that check ran.
        vi.spyOn(ctx.db.user, 'findUnique').mockResolvedValueOnce(null);
        const res = await google();
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('ACCOUNT_EXISTS');
        expect(await ctx.db.user.count()).toBe(1);
      });

      it('keeps the email reserved until the deleted account is purged', async () => {
        const first = await signUpApple();
        await ctx
          .http()
          .delete('/api/v1/me')
          .set(bearer(first.body.data.access))
          .send({ confirm: 'DELETE' })
          .expect(204);
        expect((await google()).status).toBe(409);

        await ctx.db.user.updateMany({
          data: { deletedAt: new Date(Date.now() - TimeHelpers.daysToMs(31)) },
        });
        await ctx.app.get(UsersService).purgeDeletedAccounts();
        expect((await google()).status).toBe(200);
      });
    });

    it('handles a first sign-in twice at once', async () => {
      const token = await appleToken();
      const results = await Promise.all([apple(token), apple(token)]);
      expect(results.map((res) => res.status)).toEqual([200, 200]);
      expect(results[0].body.data.user.id).toBe(results[1].body.data.user.id);
      expect(await ctx.db.user.count()).toBe(1);
    });

    describe('rejects', () => {
      const expectRejected = async (identityToken: string) => {
        const res = await apple(identityToken);
        expect(res.status).toBe(401);
        expect(res.body.code).toBe('INVALID_IDENTITY_TOKEN');
        expect(await ctx.db.user.count()).toBe(0);
      };

      it('a token for another app', async () => {
        await expectRejected(await appleToken({}, 'com.someone.else'));
      });

      it('a token from another issuer', async () => {
        await expectRejected(
          await ctx.apple.sign(
            { sub: 'x' },
            { issuer: 'https://evil.example', audience: 'com.bigbox.ona' },
          ),
        );
      });

      it('an expired token', async () => {
        await expectRejected(
          await ctx.apple.sign(
            { sub: 'x' },
            {
              issuer: APPLE_ISSUER,
              audience: 'com.bigbox.ona',
              expiresIn: '-1m',
            },
          ),
        );
      });

      it('a token signed with the wrong key', async () => {
        await expectRejected(
          await ctx.google.sign(
            { sub: 'x' },
            { issuer: APPLE_ISSUER, audience: 'com.bigbox.ona' },
          ),
        );
      });

      it('a forged token using alg none', async () => {
        const encode = (value: object) =>
          Buffer.from(JSON.stringify(value)).toString('base64url');
        await expectRejected(
          `${encode({ alg: 'none' })}.${encode({
            iss: APPLE_ISSUER,
            aud: 'com.bigbox.ona',
            sub: 'x',
            exp: 9999999999,
          })}.`,
        );
      });

      it('nonsense', async () => {
        await expectRejected('not-a-token');
      });
    });
  });

  describe('access tokens and guards', () => {
    it('requires sign-in by default', async () => {
      const res = await ctx.http().get('/api/v1/me').expect(401);
      expect(res.body).toEqual({
        success: false,
        statusCode: 401,
        code: 'UNAUTHENTICATED',
        message: 'Unauthorized Access! Sign in to continue.',
      });
    });

    it('keeps /health public', async () => {
      await ctx.http().get('/api/health').expect(200);
    });

    it('accepts a valid token', async () => {
      const { access, user } = await signInPhone();
      const res = await ctx
        .http()
        .get('/api/v1/me')
        .set(bearer(access))
        .expect(200);
      expect(res.body.data.id).toBe(user.id);
    });

    it('exposes only the allowed user fields', async () => {
      const { access } = await signInPhone();
      const res = await ctx
        .http()
        .get('/api/v1/me')
        .set(bearer(access))
        .expect(200);
      expect(Object.keys(res.body.data).sort()).toEqual([
        'createdAt',
        'email',
        'id',
        'name',
        'pendingDeletion',
        'phone',
        'role',
      ]);
      expect(res.body.data.pendingDeletion).toBeNull();
    });

    it('rejects a token signed with another secret', async () => {
      const { user } = await signInPhone();
      const forged = await new SignJWT({ sub: user.id, sid: user.id })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer(Constants.JWT_ISSUER)
        .setExpirationTime('5m')
        .sign(new TextEncoder().encode('x'.repeat(48)));
      await ctx.http().get('/api/v1/me').set(bearer(forged)).expect(401);
    });

    it('rejects an unsigned token', async () => {
      const { access } = await signInPhone();
      const [, payload] = access.split('.');
      const header = Buffer.from('{"alg":"none"}').toString('base64url');
      await ctx
        .http()
        .get('/api/v1/me')
        .set(bearer(`${header}.${payload}.`))
        .expect(401);
    });

    it('rejects an expired token', async () => {
      const { access } = await signInPhone();
      const { sub, sid } = ctx.app.get(JwtService).decode<{
        sub: string;
        sid: string;
      }>(access);
      const expired = await new SignJWT({ sub, sid })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer(Constants.JWT_ISSUER)
        .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
        .sign(new TextEncoder().encode(process.env.JWT_ACCESS_SECRET));
      await ctx.http().get('/api/v1/me').set(bearer(expired)).expect(401);
    });

    it('rejects a token with a right signature but the wrong issuer', async () => {
      const { access } = await signInPhone();
      const { sub, sid } = ctx.app.get(JwtService).decode<{
        sub: string;
        sid: string;
      }>(access);
      const token = await new SignJWT({ sub, sid })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer('someone-else')
        .setExpirationTime('5m')
        .sign(new TextEncoder().encode(process.env.JWT_ACCESS_SECRET));
      await ctx.http().get('/api/v1/me').set(bearer(token)).expect(401);
    });

    it('stops working immediately after logout', async () => {
      const { access } = await signInPhone();
      await ctx
        .http()
        .post('/api/v1/auth/logout')
        .set(bearer(access))
        .expect(204);
      await ctx.http().get('/api/v1/me').set(bearer(access)).expect(401);
    });

    it("rejects every device's token once the account is deleted", async () => {
      const phone = await signInPhone();
      const tablet = await signInPhone();
      await ctx
        .http()
        .delete('/api/v1/me')
        .set(bearer(phone.access))
        .send({ confirm: 'DELETE' })
        .expect(204);
      await ctx.http().get('/api/v1/me').set(bearer(tablet.access)).expect(401);
    });

    it('stops a refresh-replayed session at once, not at token expiry', async () => {
      const { access, refresh } = await signInPhone();
      await ctx
        .http()
        .post('/api/v1/auth/refresh')
        .send({ refresh })
        .expect(200);
      await ctx.db.session.updateMany({
        data: { rotatedAt: new Date(Date.now() - TimeHelpers.minuteToMs(1)) },
      });
      await ctx
        .http()
        .post('/api/v1/auth/refresh')
        .send({ refresh })
        .expect(401);
      await ctx.http().get('/api/v1/me').set(bearer(access)).expect(401);
    });

    it('needs no database lookup to authenticate', async () => {
      const { access } = await signInPhone();
      const findFirst = vi.spyOn(ctx.db.session, 'findFirst');
      const findUnique = vi.spyOn(ctx.db.session, 'findUnique');
      await ctx.http().get('/api/v1/me').set(bearer(access)).expect(200);
      expect(findFirst).not.toHaveBeenCalled();
      expect(findUnique).not.toHaveBeenCalled();
    });

    it("lets nobody in when Redis can't answer", async () => {
      const { access } = await signInPhone();
      vi.spyOn(ctx.redis, 'exists').mockRejectedValueOnce(new Error('down'));
      const res = await ctx.http().get('/api/v1/me').set(bearer(access));
      expect(res.status).toBe(503);
      expect(res.body.code).toBe('SERVICE_UNAVAILABLE');
    });

    it('carries only id, session and role in the token', async () => {
      const { access, user } = await signInPhone();
      const claims = JSON.parse(
        Buffer.from(access.split('.')[1], 'base64url').toString(),
      ) as Record<string, unknown>;
      expect(Object.keys(claims).sort()).toEqual(
        ['exp', 'iat', 'iss', 'role', 'sid', 'sub'].sort(),
      );
      expect(claims).toMatchObject({ sub: user.id, role: 'USER' });
    });

    it('keeps admin routes from ordinary users', async () => {
      const { access } = await signInPhone();
      const res = await ctx
        .http()
        .get('/api/v1/probe-admin')
        .set(bearer(access))
        .expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('keeps admin routes from anonymous callers', async () => {
      await ctx.http().get('/api/v1/probe-admin').expect(401);
    });

    it('carries a role change at the next refresh, but never lets an app session into admin routes', async () => {
      const { access, refresh, user } = await signInPhone();
      await ctx.db.user.update({
        where: { id: user.id },
        data: { role: 'ADMIN' },
      });
      // The role travels in the token, so the old one still says USER.
      const before = await ctx
        .http()
        .get('/api/v1/probe-admin')
        .set(bearer(access))
        .expect(403);
      expect(before.body.code).toBe('FORBIDDEN');

      const res = await ctx
        .http()
        .post('/api/v1/auth/refresh')
        .send({ refresh })
        .expect(200);
      const fresh = res.body.data.access as string;
      const claims = JSON.parse(
        Buffer.from(fresh.split('.')[1], 'base64url').toString(),
      ) as Record<string, unknown>;
      expect(claims.role).toBe('ADMIN');
      // Admin routes want an Ona Admin session (password and code).
      const after = await ctx
        .http()
        .get('/api/v1/probe-admin')
        .set(bearer(fresh))
        .expect(403);
      expect(after.body.code).toBe('ADMIN_PASSWORD_SIGN_IN');
    });

    it('never lets a client set its own role', async () => {
      const { access } = await signInPhone();
      await ctx
        .http()
        .patch('/api/v1/me')
        .set(bearer(access))
        .send({ role: 'ADMIN' })
        .expect(422);
    });
  });

  describe('refresh tokens', () => {
    const refresh = (token: string) =>
      ctx.http().post('/api/v1/auth/refresh').send({ refresh: token });

    const expireGrace = () =>
      ctx.db.session.updateMany({
        data: {
          rotatedAt: new Date(
            Date.now() -
              TimeHelpers.secondsToMs(
                Constants.REFRESH_REUSE_GRACE_SECONDS + 1,
              ),
          ),
        },
      });

    it('rotates, and the new pair works', async () => {
      const first = await signInPhone();
      const res = await refresh(first.refresh).expect(200);
      expect(res.body.data.refresh).not.toBe(first.refresh);
      await ctx
        .http()
        .get('/api/v1/me')
        .set(bearer(res.body.data.access))
        .expect(200);
    });

    it('stores only a hash', async () => {
      const { refresh: token } = await signInPhone();
      const session = await ctx.db.session.findFirstOrThrow();
      const [, secret] = token.split('.');
      expect(session.refreshTokenHash).not.toContain(secret);
    });

    it('lets a client retry if it lost the response', async () => {
      const { refresh: original } = await signInPhone();
      await refresh(original).expect(200);
      const retry = await refresh(original).expect(200);
      await refresh(retry.body.data.refresh).expect(200);
    });

    it('revokes the session when an old token is replayed later', async () => {
      const { refresh: stolen, access } = await signInPhone();
      const rotated = await refresh(stolen).expect(200);
      await expireGrace();

      await refresh(stolen).expect(401);

      await refresh(rotated.body.data.refresh).expect(401);
      await ctx.http().get('/api/v1/me').set(bearer(access)).expect(401);
    });

    it("can't extend the grace window by retrying", async () => {
      const { refresh: stolen } = await signInPhone();
      await refresh(stolen).expect(200);
      const before = await ctx.db.session.findFirstOrThrow();
      await refresh(stolen).expect(200);
      const after = await ctx.db.session.findFirstOrThrow();
      expect(after.rotatedAt).toEqual(before.rotatedAt);
    });

    it('rejects a token for a session it does not belong to', async () => {
      const a = await signInPhone(PHONE);
      const b = await signInPhone(OTHER_PHONE);
      const [sessionA] = a.refresh.split('.');
      const [, secretB] = b.refresh.split('.');
      await refresh(`${sessionA}.${secretB}`).expect(401);

      // A wrong guess must not sign the real owner out.
      await refresh(a.refresh).expect(200);
    });

    it.each(['nonsense', 'a.b', '.', 'not-a-uuid.secret'])(
      'rejects %s',
      async (token) => {
        const res = await refresh(token).expect(401);
        expect(res.body.code).toBe('INVALID_REFRESH_TOKEN');
      },
    );

    it('rejects an expired session', async () => {
      const { refresh: token } = await signInPhone();
      await ctx.db.session.updateMany({
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await refresh(token).expect(401);
    });

    it('rejects after logout', async () => {
      const { access, refresh: token } = await signInPhone();
      await ctx
        .http()
        .post('/api/v1/auth/logout')
        .set(bearer(access))
        .expect(204);
      await refresh(token).expect(401);
    });

    it('lets only one parallel refresh of the same token rotate cleanly', async () => {
      const { refresh: token } = await signInPhone();
      const results = await Promise.all([refresh(token), refresh(token)]);
      expect(results.some((res) => res.status === 200)).toBe(true);
      expect(results.every((res) => [200, 401].includes(res.status))).toBe(
        true,
      );
      expect((await ctx.db.session.findFirstOrThrow()).revokedAt).toBeNull();
    });
  });

  describe('/me', () => {
    it('updates the name, trimmed, keeping its capitals', async () => {
      const { access } = await signInPhone();
      const res = await ctx
        .http()
        .patch('/api/v1/me')
        .set(bearer(access))
        .send({ name: ' Mr & Mrs Adeyemi ' })
        .expect(200);
      expect(res.body.data).toMatchObject({ name: 'Mr & Mrs Adeyemi' });
    });

    it("won't take an email it can't verify", async () => {
      const { access } = await signInPhone();
      await ctx
        .http()
        .patch('/api/v1/me')
        .set(bearer(access))
        .send({ email: 'someone-else@example.com' })
        .expect(422);
    });

    it('needs a code to change the phone', async () => {
      const { access } = await signInPhone();
      const res = await ctx
        .http()
        .patch('/api/v1/me')
        .set(bearer(access))
        .send({ phone: OTHER_PHONE })
        .expect(422);
      expect(res.body.field).toBe('code');
    });

    it('changes the phone with a code, including how you sign in', async () => {
      const { access, user } = await signInPhone();
      await startCode(OTHER_PHONE, 'change-phone', access).expect(204);
      await ctx
        .http()
        .patch('/api/v1/me')
        .set(bearer(access))
        .send({
          phone: OTHER_PHONE,
          code: ctx.messaging.lastCode(OTHER_PHONE),
        })
        .expect(200);

      const next = await signInPhone(OTHER_PHONE);
      expect(next.user.id).toBe(user.id);
    });

    it("won't accept a sign-in code as a change-phone code", async () => {
      const { access } = await signInPhone();
      await startCode(OTHER_PHONE).expect(204);
      await ctx
        .http()
        .patch('/api/v1/me')
        .set(bearer(access))
        .send({
          phone: OTHER_PHONE,
          code: ctx.messaging.lastCode(OTHER_PHONE),
        })
        .expect(401);
    });

    it("won't move to a number another account signs in with", async () => {
      await signInPhone(OTHER_PHONE);
      const { access } = await signInPhone();
      await startCode(OTHER_PHONE, 'change-phone', access).expect(204);
      const res = await ctx
        .http()
        .patch('/api/v1/me')
        .set(bearer(access))
        .send({
          phone: OTHER_PHONE,
          code: ctx.messaging.lastCode(OTHER_PHONE),
        })
        .expect(409);
      expect(res.body.code).toBe('IDENTITY_TAKEN');
    });
  });

  describe('deleting an account', () => {
    it('needs the typed confirmation', async () => {
      const { access } = await signInPhone();
      const res = await ctx
        .http()
        .delete('/api/v1/me')
        .set(bearer(access))
        .send({ confirm: 'yes' })
        .expect(422);
      expect(res.body.message).toBe('Type DELETE to confirm.');
    });

    const deleteMe = (access: string) =>
      ctx
        .http()
        .delete('/api/v1/me')
        .set(bearer(access))
        .send({ confirm: 'DELETE' })
        .expect(204);
    const daysAgo = (days: number) =>
      new Date(Date.now() - TimeHelpers.daysToMs(days));
    const purge = () => ctx.app.get(UsersService).purgeDeletedAccounts();

    it('signs out everywhere but keeps details for the grace period', async () => {
      const { access, refresh, user } = await signInPhone();
      await deleteMe(access);

      await ctx.http().get('/api/v1/me').set(bearer(access)).expect(401);
      await ctx
        .http()
        .post('/api/v1/auth/refresh')
        .send({ refresh })
        .expect(401);

      const row = await ctx.db.user.findUniqueOrThrow({
        where: { id: user.id },
      });
      expect(row).toMatchObject({ phone: PHONE, purgedAt: null });
      expect(row.deletedAt).not.toBeNull();
      expect(await ctx.db.authIdentity.count()).toBe(1);
    });

    it("doesn't restore on sign-in: it waits for Restore, until when it's wiped", async () => {
      const first = await signInPhone();
      expect(first.pendingDeletion).toBeNull();
      await deleteMe(first.access);

      const again = await signInPhone();
      expect(again.user.id).toBe(first.user.id);
      const purgeAt = new Date(again.pendingDeletion!.purgeAt).getTime();
      const row = await ctx.db.user.findUniqueOrThrow({
        where: { id: first.user.id },
      });
      expect(row.deletedAt).not.toBeNull();
      expect(purgeAt).toBe(
        row.deletedAt!.getTime() +
          TimeHelpers.daysToMs(Constants.ACCOUNT_DELETION_GRACE_DAYS),
      );

      // Only /me, restore and sign-out work meanwhile.
      const me = await ctx
        .http()
        .get('/api/v1/me')
        .set(bearer(again.access))
        .expect(200);
      expect(me.body.data.pendingDeletion.purgeAt).toBe(
        again.pendingDeletion!.purgeAt,
      );
      const blocked = await ctx
        .http()
        .get('/api/v1/weddings')
        .set(bearer(again.access))
        .expect(403);
      expect(blocked.body.code).toBe('ACCOUNT_DELETED');

      // Refreshing keeps it waiting rather than signing the device out.
      const refreshed = await ctx
        .http()
        .post('/api/v1/auth/refresh')
        .send({ refresh: again.refresh })
        .expect(200);
      await ctx
        .http()
        .get('/api/v1/weddings')
        .set(bearer(refreshed.body.data.access))
        .expect(403);
    });

    it('restores on purpose, and returns a normal session', async () => {
      const first = await signInPhone();
      await deleteMe(first.access);
      const pending = await signInPhone();

      const res = await ctx
        .http()
        .post('/api/v1/me/restore')
        .set(bearer(pending.access))
        .expect(200);
      expect(res.body.data.pendingDeletion).toBeNull();
      expect(res.body.data.user.id).toBe(first.user.id);
      expect(res.body.data.user.pendingDeletion).toBeNull();
      const row = await ctx.db.user.findUniqueOrThrow({
        where: { id: first.user.id },
      });
      expect(row.deletedAt).toBeNull();

      await ctx
        .http()
        .get('/api/v1/weddings')
        .set(bearer(res.body.data.access))
        .expect(200);
      // The old refresh token is spent; the new one keeps the session going.
      await ctx
        .http()
        .post('/api/v1/auth/refresh')
        .send({ refresh: res.body.data.refresh })
        .expect(200);

      // Pressing Restore twice does no harm.
      await ctx
        .http()
        .post('/api/v1/me/restore')
        .set(bearer(res.body.data.access))
        .expect(200);
    });

    it('can sign out instead of restoring, and stays deleted', async () => {
      const first = await signInPhone();
      await deleteMe(first.access);
      const pending = await signInPhone();
      await ctx
        .http()
        .post('/api/v1/auth/logout')
        .set(bearer(pending.access))
        .expect(204);
      await ctx
        .http()
        .get('/api/v1/me')
        .set(bearer(pending.access))
        .expect(401);
      const row = await ctx.db.user.findUniqueOrThrow({
        where: { id: first.user.id },
      });
      expect(row.deletedAt).not.toBeNull();
    });

    it('purges details and sign-in methods after the grace period', async () => {
      const { access, user } = await signInPhone();
      await deleteMe(access);
      await ctx.db.user.update({
        where: { id: user.id },
        data: { deletedAt: daysAgo(Constants.ACCOUNT_DELETION_GRACE_DAYS + 1) },
      });

      expect(await purge()).toBe(1);
      const row = await ctx.db.user.findUniqueOrThrow({
        where: { id: user.id },
      });
      expect(row).toMatchObject({ name: null, email: null, phone: null });
      expect(row.purgedAt).not.toBeNull();
      expect(await ctx.db.authIdentity.count()).toBe(0);

      // The number is free again, for a brand new account.
      const fresh = await signInPhone();
      expect(fresh.user.id).not.toBe(user.id);
      expect(fresh.pendingDeletion).toBeNull();
    });

    it('leaves accounts still inside the grace period', async () => {
      const { access, user } = await signInPhone();
      await deleteMe(access);
      await ctx.db.user.update({
        where: { id: user.id },
        data: { deletedAt: daysAgo(Constants.ACCOUNT_DELETION_GRACE_DAYS - 1) },
      });
      expect(await purge()).toBe(0);
    });

    it('never purges an account that was restored', async () => {
      const first = await signInPhone();
      await ctx.db.user.update({
        where: { id: first.user.id },
        data: { deletedAt: daysAgo(40) },
      });
      const pending = await signInPhone();
      await ctx
        .http()
        .post('/api/v1/me/restore')
        .set(bearer(pending.access))
        .expect(200);
      expect(await purge()).toBe(0);
    });
  });

  describe('identities', () => {
    const list = async (access: string) => {
      const res = await ctx
        .http()
        .get('/api/v1/me/identities')
        .set(bearer(access))
        .expect(200);
      return res.body.data as Array<{
        id: string;
        provider: string;
        phone?: string;
      }>;
    };

    const connectApple = async (access: string, sub = 'apple-user-1') =>
      ctx
        .http()
        .post('/api/v1/me/identities/apple')
        .set(bearer(access))
        .send({ identityToken: await appleToken({ sub }) });

    it('lists methods, hiding opaque subjects', async () => {
      const { access } = await signInPhone();
      await connectApple(access);
      const identities = await list(access);
      expect(
        identities
          .map(({ provider }) => provider)
          .sort((a, b) => a.localeCompare(b)),
      ).toEqual(['apple', 'phone']);
      expect(identities.find((i) => i.provider === 'phone')?.phone).toBe(PHONE);
      expect(JSON.stringify(identities)).not.toContain('apple-user-1');
    });

    it('connects Apple so it then signs in to the same account', async () => {
      const { access, user } = await signInPhone();
      await (
        await connectApple(access)
      ).body;
      const res = await ctx
        .http()
        .post('/api/v1/auth/apple')
        .send({ identityToken: await appleToken(), ...SIGN_UP })
        .expect(200);
      expect(res.body.data.user.id).toBe(user.id);
    });

    it('fills an empty email from a connected provider', async () => {
      const { access } = await signInPhone();
      await ctx
        .http()
        .post('/api/v1/me/identities/google')
        .set(bearer(access))
        .send({
          idToken: await googleToken({
            email: 'ada@example.com',
            email_verified: true,
          }),
        })
        .expect(201);
      const me = await ctx
        .http()
        .get('/api/v1/me')
        .set(bearer(access))
        .expect(200);
      expect(me.body.data.email).toBe('ada@example.com');
    });

    it("connects a provider without taking another account's email", async () => {
      const email = { email: 'ada@example.com', email_verified: true };
      await ctx
        .http()
        .post('/api/v1/auth/apple')
        .send({ identityToken: await appleToken(email), ...SIGN_UP })
        .expect(200);

      const { access } = await signInPhone();
      await ctx
        .http()
        .post('/api/v1/me/identities/google')
        .set(bearer(access))
        .send({ idToken: await googleToken(email) })
        .expect(201);
      const me = await ctx
        .http()
        .get('/api/v1/me')
        .set(bearer(access))
        .expect(200);
      expect(me.body.data.email).toBeNull();
    });

    it('fills an empty profile phone when connecting one', async () => {
      const apple = await ctx
        .http()
        .post('/api/v1/auth/apple')
        .send({ identityToken: await appleToken(), ...SIGN_UP });
      const { access } = apple.body.data;
      await startCode(PHONE, 'change-phone', access).expect(204);
      await ctx
        .http()
        .post('/api/v1/me/identities/phone')
        .set(bearer(access))
        .send({ phone: PHONE, code: ctx.messaging.lastCode(PHONE) })
        .expect(201);
      const me = await ctx
        .http()
        .get('/api/v1/me')
        .set(bearer(access))
        .expect(200);
      expect(me.body.data.phone).toBe(PHONE);
    });

    it('connects a phone with a code', async () => {
      const apple = await ctx
        .http()
        .post('/api/v1/auth/apple')
        .send({ identityToken: await appleToken(), ...SIGN_UP });
      const { access } = apple.body.data;

      await startCode(PHONE, 'change-phone', access).expect(204);
      await ctx
        .http()
        .post('/api/v1/me/identities/phone')
        .set(bearer(access))
        .send({ phone: PHONE, code: ctx.messaging.lastCode(PHONE) })
        .expect(201);
      expect(await list(access)).toHaveLength(2);
    });

    it("won't connect a phone without its code", async () => {
      const { access } = await signInPhone();
      await ctx
        .http()
        .post('/api/v1/me/identities/phone')
        .set(bearer(access))
        .send({ phone: OTHER_PHONE })
        .expect(422);
    });

    it('refuses an identity another account holds', async () => {
      await ctx
        .http()
        .post('/api/v1/auth/apple')
        .send({ identityToken: await appleToken(), ...SIGN_UP })
        .expect(200);
      const { access } = await signInPhone();
      const res = await connectApple(access);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('IDENTITY_TAKEN');
    });

    it('rejects a bad token when connecting', async () => {
      const { access } = await signInPhone();
      await ctx
        .http()
        .post('/api/v1/me/identities/apple')
        .set(bearer(access))
        .send({ identityToken: await appleToken({}, 'com.other.app') })
        .expect(401);
    });

    it('rejects an unknown provider', async () => {
      const { access } = await signInPhone();
      await ctx
        .http()
        .post('/api/v1/me/identities/facebook')
        .set(bearer(access))
        .send({})
        .expect(422);
    });

    // Removing a sign-in method is switched off for now (the route is commented
    // out in users.controller.ts): a connected method is locked to the account.
    // The logic stays in UsersService, so it's tested there, ready to switch back on.
    it('has no way to remove a connected method over the API, and it stays locked to the account', async () => {
      const mine = await signInPhone();
      await connectApple(mine.access);
      const identities = await list(mine.access);
      expect(identities).toHaveLength(2);
      for (const { id } of identities) {
        await ctx
          .http()
          .delete(`/api/v1/me/identities/${id}`)
          .set(bearer(mine.access))
          .expect(404);
      }
      expect(await list(mine.access)).toHaveLength(2);

      // Nobody else can take it, and it still signs in to this account.
      const other = await signInPhone(OTHER_PHONE);
      const taken = await connectApple(other.access);
      expect(taken.status).toBe(409);
      expect(taken.body.code).toBe('IDENTITY_TAKEN');
      const again = await ctx
        .http()
        .post('/api/v1/auth/apple')
        .send({ identityToken: await appleToken(), ...SIGN_UP })
        .expect(200);
      expect(again.body.data.user.id).toBe(mine.user.id);
    });

    describe('removing a method (service logic, route switched off)', () => {
      const users = () => ctx.app.get(UsersService);

      it("can't remove the last one", async () => {
        const { access, user } = await signInPhone();
        const [only] = await list(access);
        await expect(
          users().removeIdentity(user.id, only.id),
        ).rejects.toMatchObject({ response: { code: 'LAST_IDENTITY' } });
      });

      it('removes one when another remains', async () => {
        const { access, user } = await signInPhone();
        await connectApple(access);
        const apple = (await list(access)).find((i) => i.provider === 'apple');
        await users().removeIdentity(user.id, apple?.id as string);
        expect(await list(access)).toHaveLength(1);
      });

      it('always keeps one method through parallel removals', async () => {
        for (let round = 0; round < 8; round++) {
          await clearDatabase(ctx.db, ctx.redis);
          const { access, user } = await signInPhone(`+23480200000${round}0`);
          await ctx.db.authIdentity.createMany({
            data: ['a', 'b', 'c', 'd'].map((subject) => ({
              userId: user.id,
              provider: 'apple' as const,
              subject: `${round}-${subject}`,
            })),
          });
          const identities = await list(access);

          const results = await Promise.allSettled(
            identities.map(({ id }) => users().removeIdentity(user.id, id)),
          );

          expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(
            4,
          );
          expect(results.filter((r) => r.status === 'rejected')).toHaveLength(
            1,
          );
          expect(await list(access)).toHaveLength(1);
        }
      });

      it("can't touch another user's identity", async () => {
        const victim = await signInPhone(OTHER_PHONE);
        const { access, user } = await signInPhone();
        await connectApple(access);
        const [theirs] = await list(victim.access);
        await expect(
          users().removeIdentity(user.id, theirs.id),
        ).rejects.toMatchObject({ response: { code: 'NOT_FOUND' } });
        expect(await list(victim.access)).toHaveLength(1);
      });
    });
  });

  describe('sessions', () => {
    const list = async (access: string) => {
      const res = await ctx
        .http()
        .get('/api/v1/me/sessions')
        .set(bearer(access))
        .expect(200);
      return res.body.data as Array<Record<string, unknown>>;
    };

    it('lists devices, marks this one, and hides token hashes', async () => {
      const first = await signInPhone();
      await signInPhone();
      const sessions = await list(first.access);
      expect(sessions).toHaveLength(2);
      expect(sessions.filter((s) => s.current)).toHaveLength(1);
      expect(sessions[0]).toMatchObject(DEVICE);
      expect(JSON.stringify(sessions)).not.toMatch(/hash/i);
    });

    it('signs out another device at once', async () => {
      const phone = await signInPhone();
      const tablet = await signInPhone();
      const other = (await list(phone.access)).find((s) => !s.current);

      await ctx
        .http()
        .delete(`/api/v1/me/sessions/${other?.id as string}`)
        .set(bearer(phone.access))
        .expect(204);

      await ctx.http().get('/api/v1/me').set(bearer(tablet.access)).expect(401);
      await ctx.http().get('/api/v1/me').set(bearer(phone.access)).expect(200);
    });

    it("can't sign out another user's device", async () => {
      const victim = await signInPhone(OTHER_PHONE);
      const { access } = await signInPhone();
      const [theirs] = await list(victim.access);
      await ctx
        .http()
        .delete(`/api/v1/me/sessions/${theirs.id as string}`)
        .set(bearer(access))
        .expect(404);
      await ctx.http().get('/api/v1/me').set(bearer(victim.access)).expect(200);
    });

    it('rejects a malformed id', async () => {
      const { access } = await signInPhone();
      await ctx
        .http()
        .delete('/api/v1/me/sessions/not-a-uuid')
        .set(bearer(access))
        .expect(400);
    });
  });

  describe('rate limits', () => {
    it('limits code guesses per IP across numbers', async () => {
      const statuses: number[] = [];
      for (let i = 0; i < 11; i++) {
        const res = await ctx
          .http()
          .post('/api/v1/auth/phone/verify')
          .send({
            phone: PHONE,
            code: '000000',
            ...SIGN_UP,
          });
        statuses.push(res.status);
      }
      expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
      expect(statuses[10]).toBe(429);
    });

    it('shares the count across API instances', async () => {
      const other = await createTestApp([ProbeAdminController]);
      try {
        const guess = (app: TestContext) =>
          app
            .http()
            .post('/api/v1/auth/phone/verify')
            .send({
              phone: PHONE,
              code: '000000',
              ...SIGN_UP,
            });
        for (let i = 0; i < 5; i++) await guess(ctx).expect(401);
        for (let i = 0; i < 5; i++) await guess(other).expect(401);
        await guess(other).expect(429);
        await guess(ctx).expect(429);
      } finally {
        await other.app.close();
      }
    });

    it("refuses rather than stops limiting when Redis can't answer", async () => {
      vi.spyOn(ctx.redis, 'eval').mockRejectedValueOnce(new Error('down'));
      const res = await ctx
        .http()
        .post('/api/v1/auth/phone/start')
        .send({ phone: PHONE, purpose: 'signin' });
      expect(res.status).toBe(503);
      expect(res.body.code).toBe('SERVICE_UNAVAILABLE');
      expect(ctx.messaging.sent).toHaveLength(0);
    });

    it('answers in the usual error shape', async () => {
      let last;
      for (let i = 0; i < 11; i++) {
        last = await ctx
          .http()
          .post('/api/v1/auth/phone/verify')
          .send({
            phone: PHONE,
            code: '000000',
            ...SIGN_UP,
          });
      }
      expect(last?.body).toEqual({
        success: false,
        statusCode: 429,
        code: 'TOO_MANY_REQUESTS',
        message: 'That was a lot of tries. Wait a minute and try again.',
      });
    });
  });
});
