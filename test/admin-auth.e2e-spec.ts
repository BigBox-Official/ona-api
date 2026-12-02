import { currentStep, totpCode } from '../src/domains/admin/auth/utils/totp';
import { redact } from '../src/utils/functions/redact';
import {
  ADMIN_TEST_PASSWORD,
  clearDatabase,
  createTestApp,
  currentAdminCode,
  signInAsAdmin,
  signInWithPhone,
  type SignedInAdmin,
  type TestContext,
} from './support/test-app';

const ADMIN_PHONE = '+2348010000001';
const NEW_ADMIN_PHONE = '+2348010000002';
const USER_PHONE = '+2348087654321';
const NEW_PASSWORD = 'gele-and-agbada-at-dawn';

type Body = Record<string, any>;

describe('Ona Admin sign-in (e2e)', () => {
  let ctx: TestContext;
  let admin: SignedInAdmin;

  const api = (path: string) => `/api/v1/admin${path}`;
  const post = (path: string, body: Body = {}) =>
    ctx.http().post(api(path)).send(body);

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    admin = await signInAsAdmin(ctx, ADMIN_PHONE);
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  /** Promotes a phone account through the API; returns its temporary password. */
  async function promote(phone = NEW_ADMIN_PHONE) {
    const user = await signInWithPhone(ctx, phone);
    const res = await ctx
      .http()
      .patch(api(`/users/${user.userId}/role`))
      .set(admin.auth)
      .send({ role: 'ADMIN' })
      .expect(200);
    return {
      userId: user.userId,
      appAuth: user.auth,
      temporaryPassword: res.body.data.temporaryPassword
        .temporaryPassword as string,
    };
  }

  /** The whole first sign-in: temporary password, own password, authenticator. */
  async function firstSignIn(phone: string, temporaryPassword: string) {
    const start = await post('/auth/sign-in', {
      identifier: phone,
      password: temporaryPassword,
    }).expect(200);
    expect(start.body.data.next).toBe('change_password');
    const chosen = await post('/auth/sign-in/password', {
      challengeToken: start.body.data.challengeToken,
      newPassword: NEW_PASSWORD,
    }).expect(200);
    expect(chosen.body.data.next).toBe('enroll');
    const setup = await post('/auth/sign-in/totp/setup', {
      challengeToken: chosen.body.data.challengeToken,
    }).expect(200);
    const secret = setup.body.data.secret as string;
    const done = await post('/auth/sign-in/totp/confirm', {
      challengeToken: chosen.body.data.challengeToken,
      code: totpCode(secret, currentStep()),
    }).expect(200);
    const data = done.body.data as {
      access: string;
      refresh: string;
      recoveryCodes: string[];
    };
    return { secret, ...data };
  }

  describe('first sign-in', () => {
    it('goes temporary password → own password → authenticator → session', async () => {
      const { userId, temporaryPassword } = await promote();
      const start = await post('/auth/sign-in', {
        identifier: '0801 000 0002', // typed locally
        password: temporaryPassword,
        deviceName: 'Chrome on macOS',
      }).expect(200);
      expect(start.body.data).toEqual({
        next: 'change_password',
        challengeToken: expect.any(String),
      });
      // No tokens until every step is done.
      expect(start.body.data.access).toBeUndefined();

      const weak = await post('/auth/sign-in/password', {
        challengeToken: start.body.data.challengeToken,
        newPassword: 'password1234',
      }).expect(422);
      expect(weak.body).toMatchObject({
        code: 'WEAK_PASSWORD',
        field: 'newPassword',
      });
      await post('/auth/sign-in/password', {
        challengeToken: start.body.data.challengeToken,
        newPassword: 'short',
      }).expect(422);

      const chosen = await post('/auth/sign-in/password', {
        challengeToken: start.body.data.challengeToken,
        newPassword: NEW_PASSWORD,
      }).expect(200);
      expect(chosen.body.data.next).toBe('enroll');
      // The old challenge is spent.
      await post('/auth/sign-in/password', {
        challengeToken: start.body.data.challengeToken,
        newPassword: NEW_PASSWORD,
      }).expect(401);

      const setup = await post('/auth/sign-in/totp/setup', {
        challengeToken: chosen.body.data.challengeToken,
      }).expect(200);
      expect(setup.body.data.otpauthUri).toMatch(
        /^otpauth:\/\/totp\/Ona%20Admin%3A%2B2348010000002\?secret=[A-Z2-7]+&issuer=Ona%20Admin/,
      );
      const secret = setup.body.data.secret as string;

      const wrong = await post('/auth/sign-in/totp/confirm', {
        challengeToken: chosen.body.data.challengeToken,
        code: totpCode(secret, currentStep() + 5),
      }).expect(401);
      expect(wrong.body.code).toBe('INVALID_CODE');

      const done = await post('/auth/sign-in/totp/confirm', {
        challengeToken: chosen.body.data.challengeToken,
        code: totpCode(secret, currentStep()),
      }).expect(200);
      expect(done.body.data.recoveryCodes).toHaveLength(10);
      expect(done.body.data.recoveryCodes[0]).toMatch(
        /^[A-Z2-9]{5}-[A-Z2-9]{5}$/,
      );
      expect(done.body.data.user.id).toBe(userId);

      const auth = { Authorization: `Bearer ${done.body.data.access}` };
      await ctx.http().get(api('/stats')).set(auth).expect(200);
      const session = await ctx.db.session.findFirstOrThrow({
        where: { userId, method: 'admin_password' },
      });
      expect(session).toMatchObject({
        deviceName: 'Chrome on macOS',
        platform: 'web',
      });

      const detail = await ctx
        .http()
        .get(api(`/users/${userId}`))
        .set(admin.auth)
        .expect(200);
      expect(detail.body.data.adminPassword).toMatchObject({
        state: 'set',
        expiresAt: null,
        twoStep: { state: 'on', recoveryCodesLeft: 10 },
      });
      // Secrets stay on the server, sealed.
      const stored = await ctx.db.adminCredential.findUniqueOrThrow({
        where: { userId },
      });
      expect(stored.totpSecret).toMatch(/^v1\./);
      expect(stored.totpSecret).not.toContain(secret);
      expect(JSON.stringify(detail.body)).not.toMatch(/scrypt|v1\./);
    });

    it('turns down a temporary password after 24 hours', async () => {
      const { userId, temporaryPassword } = await promote();
      await ctx.db.adminCredential.update({
        where: { userId },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const res = await post('/auth/sign-in', {
        identifier: NEW_ADMIN_PHONE,
        password: temporaryPassword,
      }).expect(401);
      expect(res.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('needs an email or phone to make an admin', async () => {
      const bare = await ctx.db.user.create({ data: { name: 'No contact' } });
      const res = await ctx
        .http()
        .patch(api(`/users/${bare.id}/role`))
        .set(admin.auth)
        .send({ role: 'ADMIN' })
        .expect(409);
      expect(res.body.code).toBe('ADMIN_NEEDS_CONTACT');
    });
  });

  describe('signing in', () => {
    it('gives one answer for an unknown account, a non-admin and a wrong password', async () => {
      await signInWithPhone(ctx, USER_PHONE);
      const answers = await Promise.all(
        [
          { identifier: 'nobody@example.com', password: ADMIN_TEST_PASSWORD },
          { identifier: USER_PHONE, password: ADMIN_TEST_PASSWORD },
          { identifier: ADMIN_PHONE, password: 'not-the-password-at-all' },
          { identifier: 'not a phone', password: ADMIN_TEST_PASSWORD },
        ].map((body) => post('/auth/sign-in', body).expect(401)),
      );
      for (const res of answers) {
        expect(res.body).toEqual({
          success: false,
          statusCode: 401,
          code: 'INVALID_CREDENTIALS',
          message:
            "That email or phone number and password don't match an admin account.",
        });
      }
    });

    it('locks an email or phone after 5 failures from one address, whether or not it exists', async () => {
      for (const identifier of [ADMIN_PHONE, 'ghost@example.com']) {
        // The route's own 10-a-minute limit would answer first otherwise.
        const throttles = await ctx.redis.keys('ona:throttle:*');
        if (throttles.length) {
          await ctx.redis.del(...throttles.map((k) => k.replace(/^ona:/, '')));
        }
        for (let i = 0; i < 5; i += 1) {
          await post('/auth/sign-in', {
            identifier,
            password: 'wrong-password-again',
          }).expect(401);
        }
        const res = await post('/auth/sign-in', {
          identifier,
          password: ADMIN_TEST_PASSWORD,
        }).expect(429);
        expect(res.body.code).toBe('SIGN_IN_LOCKED');
        expect(res.body.retryAfter).toBeGreaterThan(800);
        expect(res.body.retryAfter).toBeLessThanOrEqual(900);
      }
      // The key holds hashes, never what was typed.
      const keys = await ctx.redis.keys('ona:admin-sign-in:*');
      expect(keys.join(' ')).not.toMatch(/ghost|2348010000001|127\.0\.0\.1/);
    });

    it('counts wrong codes towards the same lock', async () => {
      const start = await post('/auth/sign-in', {
        identifier: ADMIN_PHONE,
        password: ADMIN_TEST_PASSWORD,
      }).expect(200);
      for (let i = 0; i < 5; i += 1) {
        await post('/auth/sign-in/totp', {
          challengeToken: start.body.data.challengeToken,
          code: '000000',
        }).expect(401);
      }
      await post('/auth/sign-in/totp', {
        challengeToken: start.body.data.challengeToken,
        code: await currentAdminCode(ctx, admin.userId, admin.totpSecret),
      }).expect(429);
    });

    it('accepts each code once', async () => {
      const code = await currentAdminCode(ctx, admin.userId, admin.totpSecret);
      const challenge = async () =>
        (
          await post('/auth/sign-in', {
            identifier: ADMIN_PHONE,
            password: ADMIN_TEST_PASSWORD,
          }).expect(200)
        ).body.data.challengeToken as string;
      await post('/auth/sign-in/totp', {
        challengeToken: await challenge(),
        code,
      }).expect(200);
      const replay = await post('/auth/sign-in/totp', {
        challengeToken: await challenge(),
        code,
      }).expect(401);
      expect(replay.body.code).toBe('INVALID_CODE');
    });

    it('never lets a password alone replace an authenticator that is set up', async () => {
      const start = await post('/auth/sign-in', {
        identifier: ADMIN_PHONE,
        password: ADMIN_TEST_PASSWORD,
      }).expect(200);
      expect(start.body.data.next).toBe('totp');
      const res = await post('/auth/sign-in/totp/setup', {
        challengeToken: start.body.data.challengeToken,
      }).expect(401);
      expect(res.body.code).toBe('SIGN_IN_EXPIRED');
    });

    it('closes an open set-up once an authenticator is in place', async () => {
      const { userId, temporaryPassword } = await promote();
      const start = await post('/auth/sign-in', {
        identifier: NEW_ADMIN_PHONE,
        password: temporaryPassword,
      }).expect(200);
      const chosen = await post('/auth/sign-in/password', {
        challengeToken: start.body.data.challengeToken,
        newPassword: NEW_PASSWORD,
      }).expect(200);
      // Two enrolment challenges; the first one finishes.
      const second = await post('/auth/sign-in', {
        identifier: NEW_ADMIN_PHONE,
        password: NEW_PASSWORD,
      }).expect(200);
      expect(second.body.data.next).toBe('enroll');
      const setup = await post('/auth/sign-in/totp/setup', {
        challengeToken: chosen.body.data.challengeToken,
      }).expect(200);
      await post('/auth/sign-in/totp/confirm', {
        challengeToken: chosen.body.data.challengeToken,
        code: totpCode(setup.body.data.secret as string, currentStep()),
      }).expect(200);
      // The other can't swap in a new authenticator.
      await post('/auth/sign-in/totp/setup', {
        challengeToken: second.body.data.challengeToken,
      }).expect(401);
      const stored = await ctx.db.adminCredential.findUniqueOrThrow({
        where: { userId },
      });
      expect(stored.totpPendingSecret).toBeNull();
    });

    it('signs in with a recovery code once, emails nothing it shouldn’t and logs it', async () => {
      const { userId, temporaryPassword } = await promote();
      const { recoveryCodes } = await firstSignIn(
        NEW_ADMIN_PHONE,
        temporaryPassword,
      );
      const challenge = async () =>
        (
          await post('/auth/sign-in', {
            identifier: NEW_ADMIN_PHONE,
            password: NEW_PASSWORD,
          }).expect(200)
        ).body.data.challengeToken as string;

      const used = await post('/auth/sign-in/recovery', {
        challengeToken: await challenge(),
        recoveryCode: (recoveryCodes as string[])[3].toLowerCase(),
      }).expect(200);
      expect(used.body.data.recoveryCodesLeft).toBe(9);
      expect(used.body.data.access).toEqual(expect.any(String));

      const again = await post('/auth/sign-in/recovery', {
        challengeToken: await challenge(),
        recoveryCode: (recoveryCodes as string[])[3],
      }).expect(401);
      expect(again.body.code).toBe('INVALID_CODE');

      const log = await ctx.db.auditLog.findFirstOrThrow({
        where: { actorUserId: userId },
      });
      expect(log.meta).toMatchObject({
        operation: 'user.recovery_code_used',
        recoveryCodesLeft: 9,
      });
      expect(JSON.stringify(log.meta)).not.toContain(
        (recoveryCodes as string[])[3],
      );
    });

    it('refuses an admin’s app session on admin routes', async () => {
      const app = await signInWithPhone(ctx, ADMIN_PHONE);
      const res = await ctx.http().get(api('/stats')).set(app.auth).expect(403);
      expect(res.body.code).toBe('ADMIN_PASSWORD_SIGN_IN');
      // Signing in to Ona Admin didn't sign the app out, or the other way round.
      await ctx.http().get('/api/v1/me').set(app.auth).expect(200);
      await ctx.http().get(api('/stats')).set(admin.auth).expect(200);
    });
  });

  describe('sessions', () => {
    it('refreshes only through Ona Admin, without extending the 12 hours', async () => {
      const before = await ctx.db.session.findUniqueOrThrow({
        where: { id: admin.sessionId },
      });
      const app = await ctx
        .http()
        .post('/api/v1/auth/refresh')
        .send({ refresh: admin.refresh })
        .expect(401);
      expect(app.body.code).toBe('INVALID_REFRESH_TOKEN');

      const res = await post('/auth/refresh', {
        refresh: admin.refresh,
      }).expect(200);
      const after = await ctx.db.session.findUniqueOrThrow({
        where: { id: admin.sessionId },
      });
      expect(after.expiresAt).toEqual(before.expiresAt);
      expect(
        before.expiresAt.getTime() - before.createdAt.getTime(),
      ).toBeLessThanOrEqual(12 * 60 * 60 * 1000 + 1000);

      // App refresh tokens don't work here.
      const phone = await ctx
        .http()
        .post('/api/v1/auth/phone/start')
        .send({ phone: USER_PHONE, purpose: 'signin' })
        .expect(204);
      void phone;
      const verified = await ctx
        .http()
        .post('/api/v1/auth/phone/verify')
        .send({
          phone: USER_PHONE,
          code: ctx.messaging.lastCode(USER_PHONE),
          purpose: 'signup',
          platform: 'ios',
        })
        .expect(200);
      await post('/auth/refresh', {
        refresh: verified.body.data.refresh,
      }).expect(401);
      expect(res.body.data.refresh).not.toBe(admin.refresh);
    });

    it('ends a session after 30 minutes without an admin request', async () => {
      await ctx.db.session.update({
        where: { id: admin.sessionId },
        data: { lastSeenAt: new Date(Date.now() - 31 * 60 * 1000) },
      });
      const res = await ctx
        .http()
        .get(api('/stats'))
        .set(admin.auth)
        .expect(401);
      expect(res.body.code).toBe('SESSION_EXPIRED');
      await post('/auth/refresh', { refresh: admin.refresh }).expect(401);
    });

    it('signs out', async () => {
      await ctx.http().post(api('/auth/sign-out')).set(admin.auth).expect(204);
      await ctx.http().get(api('/stats')).set(admin.auth).expect(401);
    });
  });

  describe('managing other admins', () => {
    it('removing an admin deletes their password and ends only their Ona Admin sessions', async () => {
      const { userId, appAuth, temporaryPassword } = await promote();
      const { access } = await firstSignIn(NEW_ADMIN_PHONE, temporaryPassword);
      const auth = { Authorization: `Bearer ${access}` };
      await ctx.http().get(api('/stats')).set(auth).expect(200);

      const res = await ctx
        .http()
        .patch(api(`/users/${userId}/role`))
        .set(admin.auth)
        .send({ role: 'USER' })
        .expect(200);
      expect(res.body.data.adminPassword.state).toBe('none');
      expect(res.body.data.temporaryPassword).toBeNull();
      await ctx.http().get(api('/stats')).set(auth).expect(401);
      await ctx.http().get('/api/v1/me').set(appAuth).expect(200);
      expect(await ctx.db.adminCredential.count({ where: { userId } })).toBe(0);
      expect(await ctx.db.adminRecoveryCode.count()).toBe(0);
      await post('/auth/sign-in', {
        identifier: NEW_ADMIN_PHONE,
        password: NEW_PASSWORD,
      }).expect(401);

      const log = await ctx.db.auditLog.findFirstOrThrow({
        where: { meta: { path: ['to'], equals: 'USER' } },
      });
      expect(log.meta).toMatchObject({ passwordRemoved: true });

      // Made an admin again: a new temporary password, two-step from scratch.
      const again = await ctx
        .http()
        .patch(api(`/users/${userId}/role`))
        .set(admin.auth)
        .send({ role: 'ADMIN' })
        .expect(200);
      expect(again.body.data.temporaryPassword.temporaryPassword).not.toBe(
        temporaryPassword,
      );
      expect(again.body.data.adminPassword.twoStep.state).toBe('pending');
    });

    it('resets a password: a new temporary one, sessions end, two-step kept', async () => {
      const { userId, temporaryPassword } = await promote();
      const { access, secret } = await firstSignIn(
        NEW_ADMIN_PHONE,
        temporaryPassword,
      );
      const self = await ctx
        .http()
        .post(api(`/users/${admin.userId}/admin-password/reset`))
        .set(admin.auth)
        .expect(409);
      expect(self.body.code).toBe('CANNOT_ACT_ON_SELF');

      const res = await ctx
        .http()
        .post(api(`/users/${userId}/admin-password/reset`))
        .set(admin.auth)
        .expect(200);
      const reset = res.body.data.temporaryPassword as string;
      await ctx
        .http()
        .get(api('/stats'))
        .set({ Authorization: `Bearer ${access}` })
        .expect(401);
      await post('/auth/sign-in', {
        identifier: NEW_ADMIN_PHONE,
        password: NEW_PASSWORD,
      }).expect(401);

      const start = await post('/auth/sign-in', {
        identifier: NEW_ADMIN_PHONE,
        password: reset,
      }).expect(200);
      expect(start.body.data.next).toBe('change_password');
      const chosen = await post('/auth/sign-in/password', {
        challengeToken: start.body.data.challengeToken,
        newPassword: 'a-brand-new-long-phrase',
      }).expect(200);
      // Their authenticator still works: straight to the code.
      expect(chosen.body.data.next).toBe('totp');
      await post('/auth/sign-in/totp', {
        challengeToken: chosen.body.data.challengeToken,
        code: await currentAdminCode(ctx, userId, secret),
      }).expect(200);
    });

    it('resets two-step: set up again at the next sign-in', async () => {
      const { userId, temporaryPassword } = await promote();
      await firstSignIn(NEW_ADMIN_PHONE, temporaryPassword);
      await ctx
        .http()
        .post(api(`/users/${userId}/admin-2fa/reset`))
        .set(admin.auth)
        .expect(204);
      expect(await ctx.db.adminRecoveryCode.count()).toBe(0);
      const start = await post('/auth/sign-in', {
        identifier: NEW_ADMIN_PHONE,
        password: NEW_PASSWORD,
      }).expect(200);
      expect(start.body.data.next).toBe('enroll');
      const logs = await ctx.db.auditLog.findMany({
        where: {
          meta: { path: ['operation'], equals: 'user.admin_2fa_reset' },
        },
      });
      expect(logs).toHaveLength(1);
    });

    it('previews what deleting an account would do', async () => {
      const owner = await signInWithPhone(ctx, USER_PHONE);
      await ctx
        .http()
        .post('/api/v1/weddings')
        .set(owner.auth)
        .send({
          nameA: 'Tolu',
          nameB: 'Marco',
          timezone: 'Africa/Lagos',
          events: [{ kind: 'traditional', date: '2027-06-11' }],
        })
        .expect(201);
      const res = await ctx
        .http()
        .get(api(`/users/${owner.userId}/deletion-preview`))
        .set(admin.auth)
        .expect(200);
      expect(res.body.data).toEqual([
        expect.objectContaining({ nameA: 'Tolu', outcome: 'offline' }),
      ]);
    });
  });

  describe('your own security', () => {
    it('changes your password and signs out your other Ona Admin sessions', async () => {
      const other = await signInAsAdmin(ctx, ADMIN_PHONE);
      const wrong = await ctx
        .http()
        .post(api('/auth/password'))
        .set(admin.auth)
        .send({ currentPassword: 'nope-nope-nope', newPassword: NEW_PASSWORD })
        .expect(422);
      expect(wrong.body).toMatchObject({
        code: 'WRONG_PASSWORD',
        field: 'currentPassword',
      });
      await ctx
        .http()
        .post(api('/auth/password'))
        .set(admin.auth)
        .send({
          currentPassword: ADMIN_TEST_PASSWORD,
          newPassword: NEW_PASSWORD,
        })
        .expect(204);
      await ctx.http().get(api('/stats')).set(admin.auth).expect(200);
      await ctx.http().get(api('/stats')).set(other.auth).expect(401);
      await post('/auth/sign-in', {
        identifier: ADMIN_PHONE,
        password: NEW_PASSWORD,
      }).expect(200);
    });

    it('makes new recovery codes and moves to a new phone', async () => {
      const security = await ctx
        .http()
        .get(api('/auth/security'))
        .set(admin.auth)
        .expect(200);
      expect(security.body.data.recoveryCodesLeft).toBe(0);

      const codes = await ctx
        .http()
        .post(api('/auth/recovery-codes'))
        .set(admin.auth)
        .send({
          password: ADMIN_TEST_PASSWORD,
          code: await currentAdminCode(ctx, admin.userId, admin.totpSecret),
        })
        .expect(200);
      expect(codes.body.data.recoveryCodes).toHaveLength(10);

      const started = await ctx
        .http()
        .post(api('/auth/totp/replace'))
        .set(admin.auth)
        .send({ password: ADMIN_TEST_PASSWORD })
        .expect(200);
      const newSecret = started.body.data.secret as string;
      await ctx
        .http()
        .post(api('/auth/totp/replace/confirm'))
        .set(admin.auth)
        .send({ code: totpCode(newSecret, currentStep()) })
        .expect(204);

      const start = await post('/auth/sign-in', {
        identifier: ADMIN_PHONE,
        password: ADMIN_TEST_PASSWORD,
      }).expect(200);
      await ctx.db.adminCredential.update({
        where: { userId: admin.userId },
        data: { totpLastStep: null },
      });
      // The old phone's code no longer works; the new one does.
      await post('/auth/sign-in/totp', {
        challengeToken: start.body.data.challengeToken,
        code: totpCode(admin.totpSecret, currentStep()),
      }).expect(401);
      await post('/auth/sign-in/totp', {
        challengeToken: start.body.data.challengeToken,
        code: totpCode(newSecret, currentStep()),
      }).expect(200);
    });
  });

  it('keeps passwords, codes and secrets out of logs', () => {
    const line = redact(
      '{"identifier":"ife@onarsvp.com","password":"hunter2-hunter2","temporaryPassword":"K7QPM-4XWRT","recoveryCodes":["AAAAA-BBBBB"],"challengeToken":"abc"} otpauth://totp/Ona%20Admin:x?secret=JBSW',
    );
    expect(line).not.toMatch(/hunter2|K7QPM|AAAAA|abc"|JBSW/);
  });
});
