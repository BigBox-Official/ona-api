import { CustomConfigService } from '../src/shared/config/config.service';
import {
  clearDatabase,
  createTestApp,
  signInAsAdmin,
  signInWithPhone,
  type SignedIn,
  type TestContext,
} from './support/test-app';

const ADMIN_PHONE = '+2348010000001';
const USER_PHONE = '+2348012345678';

type Body = Record<string, any>;

const NOTICE = {
  kind: 'info',
  title: 'Keepsakes are here',
  body: 'Make a guest book PDF after your wedding.',
  platforms: ['ios', 'android', 'web'],
  dismiss: 'forever',
};

const HOUR = 60 * 60 * 1000;
const ahead = (hours: number) => new Date(Date.now() + hours * HOUR);

describe('Notices, maintenance and app versions (e2e)', () => {
  let ctx: TestContext;
  let admin: SignedIn;

  const adminGet = (path: string) =>
    ctx.http().get(`/api/v1/admin${path}`).set(admin.auth);
  const adminPost = (path: string, body: object) =>
    ctx.http().post(`/api/v1/admin${path}`).set(admin.auth).send(body);
  const adminPatch = (path: string, body: object) =>
    ctx.http().patch(`/api/v1/admin${path}`).set(admin.auth).send(body);
  const adminPut = (path: string, body: object) =>
    ctx.http().put(`/api/v1/admin${path}`).set(admin.auth).send(body);

  const config = (platform: string, version?: string) =>
    ctx
      .http()
      .get('/api/v1/public/app-config')
      .query({ platform, ...(version && { version }) });

  const createNotice = async (overrides: Body = {}) =>
    (await adminPost('/notices', { ...NOTICE, ...overrides }).expect(201)).body
      .data as Body;

  const setVersions = (platform: string, latest: string, required: string) =>
    adminPut(`/app-versions/${platform}`, {
      latest,
      required,
      notes: ['Faster guest list'],
    }).expect(200);

  const operations = async (operation: string) =>
    (
      await ctx.db.auditLog.findMany({
        where: {
          action: 'admin',
          meta: { path: ['operation'], equals: operation },
        },
      })
    ).length;

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    admin = await signInAsAdmin(ctx, ADMIN_PHONE);
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  describe('admin notices', () => {
    it('creates a notice and lists it with its status', async () => {
      const notice = await createNotice();
      expect(notice).toMatchObject({
        kind: 'info',
        status: 'live',
        version: 1,
        active: true,
        beforeSignIn: false,
        snoozeHours: null,
        createdById: admin.userId,
      });
      const list = await adminGet('/notices').expect(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.pagination.total).toBe(1);
      expect(await operations('notice.created')).toBe(1);
    });

    it('says who made and changed a notice, by name', async () => {
      await ctx.db.user.update({
        where: { id: admin.userId },
        data: { name: 'Ife Adebayo' },
      });
      const notice = await createNotice();
      const who = { id: admin.userId, name: 'Ife Adebayo' };
      expect(notice).toMatchObject({ createdBy: who, updatedBy: who });
      const list = await adminGet('/notices').expect(200);
      expect(list.body.data[0]).toMatchObject({
        createdBy: who,
        updatedBy: who,
      });
      const off = await adminPatch(`/notices/${notice.id}`, {
        active: false,
      }).expect(200);
      expect(off.body.data.updatedBy).toEqual(who);
      // A name that was never set or was purged still says someone did it.
      await ctx.db.user.update({
        where: { id: admin.userId },
        data: { name: null },
      });
      const unnamed = await adminGet('/notices').expect(200);
      expect(unnamed.body.data[0].updatedBy).toEqual({
        id: admin.userId,
        name: null,
      });
    });

    it('works out scheduled, off and ended, and filters by them', async () => {
      await createNotice({ title: 'Live' });
      await createNotice({ title: 'Later', startsAt: ahead(24) });
      await createNotice({ title: 'Paused', active: false });
      const ended = await createNotice({ title: 'Over' });
      await ctx.db.notice.update({
        where: { id: ended.id },
        data: { startsAt: ahead(-48), endsAt: ahead(-1) },
      });
      // Off and over counts as ended.
      const both = await createNotice({ title: 'Over and off', active: false });
      await ctx.db.notice.update({
        where: { id: both.id },
        data: { startsAt: ahead(-48), endsAt: ahead(-1) },
      });

      const titles = async (status: string) =>
        (await adminGet(`/notices?status=${status}`).expect(200)).body.data
          .map((n: Body) => n.title)
          .sort();
      expect(await titles('live')).toEqual(['Live']);
      expect(await titles('scheduled')).toEqual(['Later']);
      expect(await titles('off')).toEqual(['Paused']);
      expect(await titles('ended')).toEqual(['Over', 'Over and off']);
      expect((await adminGet('/notices').expect(200)).body.data).toHaveLength(
        5,
      );
      await adminGet('/notices?status=gone').expect(422);
    });

    it.each([
      ['no title', { title: '' }, 'title'],
      ['a title over 60 characters', { title: 'x'.repeat(61) }, 'title'],
      ['a body over 200 characters', { body: 'x'.repeat(201) }, 'body'],
      ['no platform', { platforms: [] }, 'platforms'],
      ['an unknown platform', { platforms: ['windows'] }, 'platforms'],
      ['a link with no words', { linkTo: 'app:help' }, 'linkLabel'],
      ['words with no link', { linkLabel: 'Open' }, 'linkTo'],
      [
        'a link that is not https',
        { linkLabel: 'Open', linkTo: 'http://example.com' },
        'linkTo',
      ],
      [
        'a screen that does not exist',
        { linkLabel: 'Open', linkTo: 'app:settings' },
        'linkTo',
      ],
      ['a version not written x.y.z', { belowVersion: '1.3' }, 'belowVersion'],
      ['a snooze with no hours', { dismiss: 'snooze' }, 'snoozeHours'],
      [
        'snooze hours on a notice that cannot be snoozed',
        { dismiss: 'forever', snoozeHours: 24 },
        'snoozeHours',
      ],
      [
        'snooze hours over 90 days',
        { dismiss: 'snooze', snoozeHours: 2161 },
        'snoozeHours',
      ],
      [
        'an end before the start',
        { startsAt: ahead(48), endsAt: ahead(24) },
        'endsAt',
      ],
      ['an end in the past', { endsAt: ahead(-1) }, 'endsAt'],
    ])('refuses %s', async (_name, overrides, field) => {
      const res = await adminPost('/notices', {
        ...NOTICE,
        ...overrides,
      }).expect(422);
      expect(res.body).toMatchObject({ code: 'VALIDATION_FAILED', field });
      expect(await ctx.db.notice.count()).toBe(0);
    });

    it('accepts a link to an app screen or an https address, and a snooze', async () => {
      await createNotice({ linkLabel: 'Open', linkTo: 'app:keepsake' });
      const snoozed = await createNotice({
        linkLabel: 'Read more',
        linkTo: 'https://onarsvp.com/help',
        dismiss: 'snooze',
        snoozeHours: 72,
        belowVersion: '1.3.0',
        beforeSignIn: true,
      });
      expect(snoozed).toMatchObject({
        snoozeHours: 72,
        belowVersion: '1.3.0',
        beforeSignIn: true,
      });
    });

    it('switches a notice off and on, each audit-logged', async () => {
      const { id } = await createNotice();
      const off = await adminPatch(`/notices/${id}`, { active: false }).expect(
        200,
      );
      expect(off.body.data).toMatchObject({ active: false, status: 'off' });
      await adminPatch(`/notices/${id}`, { active: true }).expect(200);
      expect(await operations('notice.deactivated')).toBe(1);
      expect(await operations('notice.activated')).toBe(1);
      expect(await operations('notice.updated')).toBe(0);
    });

    it('leaves what it is not given alone, and clears with null', async () => {
      const { id } = await createNotice({
        linkLabel: 'Open',
        linkTo: 'app:help',
        endsAt: ahead(24),
        belowVersion: '2.0.0',
      });
      const renamed = await adminPatch(`/notices/${id}`, {
        title: 'New title',
      }).expect(200);
      expect(renamed.body.data).toMatchObject({
        title: 'New title',
        linkLabel: 'Open',
        belowVersion: '2.0.0',
      });
      const cleared = await adminPatch(`/notices/${id}`, {
        linkLabel: null,
        linkTo: null,
        endsAt: null,
        belowVersion: null,
      }).expect(200);
      expect(cleared.body.data).toMatchObject({
        linkLabel: null,
        linkTo: null,
        endsAt: null,
        belowVersion: null,
      });
      const log = await ctx.db.auditLog.findMany({
        where: { meta: { path: ['operation'], equals: 'notice.updated' } },
      });
      expect(log).toHaveLength(2);
      expect(JSON.stringify(log[0].meta)).toContain('title');
    });

    it('refuses a half link after a change', async () => {
      const { id } = await createNotice({
        linkLabel: 'Open',
        linkTo: 'app:help',
      });
      await adminPatch(`/notices/${id}`, { linkTo: null }).expect(422);
    });

    it('turns the snooze hours off when the notice stops being snoozable', async () => {
      const { id } = await createNotice({ dismiss: 'snooze', snoozeHours: 24 });
      const res = await adminPatch(`/notices/${id}`, {
        dismiss: 'forever',
      }).expect(200);
      expect(res.body.data).toMatchObject({
        dismiss: 'forever',
        snoozeHours: null,
      });
    });

    it('shows a notice again by raising its version, never for one that cannot be put away', async () => {
      const { id } = await createNotice();
      const again = await adminPatch(`/notices/${id}`, {
        showAgain: true,
      }).expect(200);
      expect(again.body.data.version).toBe(2);
      const log = await ctx.db.auditLog.findFirstOrThrow({
        where: { meta: { path: ['operation'], equals: 'notice.updated' } },
      });
      expect((log.meta as Body).shownAgain).toBe(true);

      const fixed = await createNotice({ dismiss: 'never' });
      const refused = await adminPatch(`/notices/${fixed.id}`, {
        showAgain: true,
      }).expect(422);
      expect(refused.body.field).toBe('showAgain');
    });

    it('will not switch on a notice that has ended until its end moves', async () => {
      const { id } = await createNotice({ active: false });
      await ctx.db.notice.update({
        where: { id },
        data: { startsAt: ahead(-48), endsAt: ahead(-1) },
      });
      const refused = await adminPatch(`/notices/${id}`, {
        active: true,
      }).expect(409);
      expect(refused.body.code).toBe('NOTICE_ENDED');

      const moved = await adminPatch(`/notices/${id}`, {
        active: true,
        endsAt: ahead(24),
      }).expect(200);
      expect(moved.body.data.status).toBe('live');
    });

    it('can still edit the words of an ended notice', async () => {
      const { id } = await createNotice();
      await ctx.db.notice.update({
        where: { id },
        data: { startsAt: ahead(-48), endsAt: ahead(-1) },
      });
      await adminPatch(`/notices/${id}`, { title: 'Corrected' }).expect(200);
    });

    it('deletes a notice for good and keeps the audit entry', async () => {
      const { id } = await createNotice();
      await ctx
        .http()
        .delete(`/api/v1/admin/notices/${id}`)
        .set(admin.auth)
        .expect(204);
      expect(await ctx.db.notice.count()).toBe(0);
      expect(await operations('notice.deleted')).toBe(1);
      await ctx
        .http()
        .delete(`/api/v1/admin/notices/${id}`)
        .set(admin.auth)
        .expect(404);
    });

    it('is only for platform admins', async () => {
      const user = await signInWithPhone(ctx, USER_PHONE);
      await ctx.http().get('/api/v1/admin/notices').set(user.auth).expect(403);
      await ctx.http().get('/api/v1/admin/notices').expect(401);
      await ctx
        .http()
        .post('/api/v1/admin/notices')
        .set(user.auth)
        .send(NOTICE)
        .expect(403);
    });
  });

  describe('admin app versions', () => {
    it('lists both phone apps, set or not', async () => {
      const before = await adminGet('/app-versions').expect(200);
      expect(before.body.data.map((v: Body) => v.platform)).toEqual([
        'ios',
        'android',
      ]);
      expect(before.body.data[0]).toMatchObject({
        latest: null,
        required: null,
        notes: [],
      });

      await setVersions('ios', '1.4.0', '1.2.0');
      const after = await adminGet('/app-versions').expect(200);
      expect(after.body.data[0]).toMatchObject({
        platform: 'ios',
        latest: '1.4.0',
        required: '1.2.0',
        notes: ['Faster guest list'],
      });
    });

    it('says who set each version, by name', async () => {
      await ctx.db.user.update({
        where: { id: admin.userId },
        data: { name: 'Ife Adebayo' },
      });
      const before = await adminGet('/app-versions').expect(200);
      expect(before.body.data[0].updatedBy).toBeNull();
      await setVersions('ios', '1.4.0', '1.2.0');
      const after = await adminGet('/app-versions').expect(200);
      expect(after.body.data[0].updatedBy).toEqual({
        id: admin.userId,
        name: 'Ife Adebayo',
      });
      expect(after.body.data[1].updatedBy).toBeNull();
    });

    it('audit-logs the change with before and after', async () => {
      await setVersions('android', '1.0.0', '1.0.0');
      await setVersions('android', '1.1.0', '1.0.0');
      const logs = await ctx.db.auditLog.findMany({
        where: { meta: { path: ['operation'], equals: 'app_version.set' } },
        orderBy: { at: 'asc' },
      });
      expect(logs).toHaveLength(2);
      expect(logs[1].meta).toMatchObject({
        platform: 'android',
        from: { latest: '1.0.0', required: '1.0.0' },
        to: { latest: '1.1.0', required: '1.0.0' },
        notes: 1,
      });
    });

    it.each([
      [
        'a version not written x.y.z',
        { latest: '1.4', required: '1.2.0' },
        'latest',
      ],
      [
        'required newer than latest',
        { latest: '1.2.0', required: '1.3.0' },
        'required',
      ],
      [
        'more than 5 notes',
        {
          latest: '1.4.0',
          required: '1.2.0',
          notes: ['a', 'b', 'c', 'd', 'e', 'f'],
        },
        'notes',
      ],
      [
        'a note over 80 characters',
        { latest: '1.4.0', required: '1.2.0', notes: ['x'.repeat(81)] },
        'notes',
      ],
    ])('refuses %s', async (_name, body, field) => {
      const res = await adminPut('/app-versions/ios', {
        notes: [],
        ...body,
      }).expect(422);
      expect(res.body.field).toBe(field);
    });

    it('has no version for the web, and refuses unknown platforms', async () => {
      const web = await adminPut('/app-versions/web', {
        latest: '1.0.0',
        required: '1.0.0',
        notes: [],
      }).expect(422);
      expect(web.body.field).toBe('platform');
      await adminPut('/app-versions/windows', {
        latest: '1.0.0',
        required: '1.0.0',
        notes: [],
      }).expect(422);
    });
  });

  describe('the public app config', () => {
    it('needs no sign-in, can be cached for a minute, and needs a platform', async () => {
      const res = await config('web').expect(200);
      expect(res.headers['cache-control']).toBe('public, max-age=60');
      expect(res.body.data).toEqual({
        update: null,
        maintenance: { on: false },
        notices: [],
      });
      await ctx.http().get('/api/v1/public/app-config').expect(422);
      await config('windows').expect(422);
    });

    it('says whether an update is none, available or required', async () => {
      await setVersions('ios', '1.4.0', '1.2.0');
      const status = async (version?: string) =>
        (await config('ios', version).expect(200)).body.data.update;

      expect(await status('1.4.0')).toMatchObject({ status: 'none' });
      expect(await status('1.5.0')).toMatchObject({ status: 'none' });
      expect(await status('1.3.0')).toMatchObject({
        status: 'available',
        latest: '1.4.0',
        required: '1.2.0',
        notes: ['Faster guest list'],
      });
      expect(await status('1.1.9')).toMatchObject({ status: 'required' });
      // Fails open: a missing or unreadable version is never told to update.
      expect(await status()).toMatchObject({ status: 'none' });
      expect(await status('beta')).toMatchObject({ status: 'none' });
    });

    it('gives the store link from settings, per platform', async () => {
      const env = ctx.app.get(CustomConfigService).env as unknown as {
        stores: { iosUrl: string; androidUrl: string };
      };
      env.stores.iosUrl = 'https://apps.apple.com/app/ona';
      env.stores.androidUrl = 'https://play.google.com/store/apps/ona';
      await setVersions('ios', '1.4.0', '1.2.0');
      await setVersions('android', '2.0.0', '1.0.0');
      expect((await config('ios', '1.0.0')).body.data.update.storeUrl).toBe(
        'https://apps.apple.com/app/ona',
      );
      expect((await config('android', '1.0.0')).body.data.update.storeUrl).toBe(
        'https://play.google.com/store/apps/ona',
      );
    });

    it('has nothing to say about updates for a platform not set up yet', async () => {
      const res = await config('android', '1.0.0').expect(200);
      expect(res.body.data.update).toMatchObject({
        status: 'none',
        notes: [],
      });
    });

    it('shows only notices that are live now, for this platform', async () => {
      await createNotice({ title: 'Everyone' });
      await createNotice({ title: 'Phones', platforms: ['ios', 'android'] });
      await createNotice({ title: 'Web only', platforms: ['web'] });
      await createNotice({ title: 'Later', startsAt: ahead(24) });
      await createNotice({ title: 'Paused', active: false });
      const over = await createNotice({ title: 'Over' });
      await ctx.db.notice.update({
        where: { id: over.id },
        data: { startsAt: ahead(-48), endsAt: ahead(-1) },
      });

      const titles = async (platform: string) =>
        (await config(platform, '1.0.0').expect(200)).body.data.notices
          .map((n: Body) => n.title)
          .sort();
      expect(await titles('ios')).toEqual(['Everyone', 'Phones']);
      expect(await titles('web')).toEqual(['Everyone', 'Web only']);
    });

    it('shows a notice for old builds only to builds older than it', async () => {
      await createNotice({ title: 'Update soon', belowVersion: '1.3.0' });
      const titles = async (platform: string, version?: string) =>
        (await config(platform, version).expect(200)).body.data.notices.map(
          (n: Body) => n.title,
        );
      expect(await titles('ios', '1.2.9')).toEqual(['Update soon']);
      expect(await titles('ios', '1.3.0')).toEqual([]);
      expect(await titles('ios', '2.0.0')).toEqual([]);
      // Can't tell how old the build is, so it isn't shown.
      expect(await titles('ios')).toEqual([]);
      expect(await titles('ios', 'beta')).toEqual([]);
      expect(await titles('web', '1.0.0')).toEqual([]);
    });

    it('puts the most urgent first, then the newest', async () => {
      await createNotice({
        title: 'Good old',
        kind: 'good',
        startsAt: ahead(-5),
      });
      await createNotice({ title: 'Info', kind: 'info', startsAt: ahead(-4) });
      await createNotice({
        title: 'Heads old',
        kind: 'heads',
        startsAt: ahead(-3),
      });
      await createNotice({
        title: 'Heads new',
        kind: 'heads',
        startsAt: ahead(-2),
      });
      await createNotice({
        title: 'Important',
        kind: 'important',
        startsAt: ahead(-6),
      });
      const res = await config('ios', '1.0.0').expect(200);
      expect(res.body.data.notices.map((n: Body) => n.title)).toEqual([
        'Important',
        'Heads new',
        'Heads old',
        'Info',
        'Good old',
      ]);
    });

    it('describes a notice for the client, as plain text', async () => {
      await createNotice({
        title: '<b>Heads up</b>',
        kind: 'heads',
        linkLabel: 'Open',
        linkTo: 'app:keepsake',
        dismiss: 'snooze',
        snoozeHours: 48,
        beforeSignIn: true,
        endsAt: ahead(24),
      });
      const [notice] = (await config('ios', '1.0.0').expect(200)).body.data
        .notices;
      expect(notice).toMatchObject({
        version: 1,
        kind: 'heads',
        title: '<b>Heads up</b>',
        link: { label: 'Open', to: 'app:keepsake' },
        dismiss: 'snooze',
        snoozeHours: 48,
        beforeSignIn: true,
      });
      expect(notice.endsAt).toBeDefined();
      // Nothing the client doesn't need.
      expect(notice).not.toHaveProperty('platforms');
      expect(notice).not.toHaveProperty('createdById');
      expect(notice).not.toHaveProperty('active');
    });

    it('carries a changed version so people who put it away see it again', async () => {
      const { id } = await createNotice();
      await adminPatch(`/notices/${id}`, { showAgain: true }).expect(200);
      const [notice] = (await config('web').expect(200)).body.data.notices;
      expect(notice).toMatchObject({ id, version: 2 });
    });
  });

  describe('maintenance mode', () => {
    const turnOn = (body: object = {}) =>
      adminPut('/maintenance', {
        on: true,
        message: 'We are upgrading the guest list.',
        until: 'about 20 minutes',
        ...body,
      }).expect(200);

    it('starts off, and records who switched it', async () => {
      const before = await adminGet('/maintenance').expect(200);
      expect(before.body.data).toMatchObject({
        on: false,
        message: null,
        changedAt: null,
      });
      await turnOn();
      const after = await adminGet('/maintenance').expect(200);
      expect(after.body.data).toMatchObject({
        on: true,
        message: 'We are upgrading the guest list.',
        until: 'about 20 minutes',
        changedById: admin.userId,
      });
      expect(await operations('maintenance.on')).toBe(1);
    });

    it('says who switched it, by name', async () => {
      await ctx.db.user.update({
        where: { id: admin.userId },
        data: { name: 'Ife Adebayo' },
      });
      const who = { id: admin.userId, name: 'Ife Adebayo' };
      expect(
        (await adminGet('/maintenance').expect(200)).body.data.changedBy,
      ).toBeNull();
      const set = await turnOn();
      expect(set.body.data.changedBy).toEqual(who);
      expect(
        (await adminGet('/maintenance').expect(200)).body.data.changedBy,
      ).toEqual(who);
    });

    it('answers 503 MAINTENANCE on the routes the apps use, sign-in included', async () => {
      const user = await signInWithPhone(ctx, USER_PHONE);
      await turnOn();

      const me = await ctx.http().get('/api/v1/me').set(user.auth).expect(503);
      expect(me.body).toMatchObject({
        success: false,
        statusCode: 503,
        code: 'MAINTENANCE',
        message: 'We are upgrading the guest list.',
        until: 'about 20 minutes',
      });
      const signIn = await ctx
        .http()
        .post('/api/v1/auth/phone/start')
        .send({ phone: USER_PHONE, purpose: 'signin' })
        .expect(503);
      expect(signIn.body.code).toBe('MAINTENANCE');
      const refresh = await ctx
        .http()
        .post('/api/v1/auth/refresh')
        .send({ refresh: 'whatever' })
        .expect(503);
      expect(refresh.body.code).toBe('MAINTENANCE');
      await ctx.http().get('/api/v1/weddings').set(user.auth).expect(503);
      await ctx
        .http()
        .get('/api/v1/banks')
        .query({ country: 'NG' })
        .expect(503);
    });

    it('has a plain default message and no time when none was given', async () => {
      await turnOn({ message: undefined, until: undefined });
      const res = await ctx.http().get('/api/v1/music').expect(503);
      expect(res.body.code).toBe('MAINTENANCE');
      expect(res.body.message).toMatch(/back in a few minutes/);
      expect(res.body).not.toHaveProperty('until');
    });

    it('leaves the admin portal, app config, health and notifications up', async () => {
      await turnOn();
      await adminGet('/maintenance').expect(200);
      await adminGet('/notices').expect(200);
      const appConfig = await config('ios', '1.0.0').expect(200);
      expect(appConfig.body.data.maintenance).toEqual({
        on: true,
        message: 'We are upgrading the guest list.',
        until: 'about 20 minutes',
      });
      await ctx.http().get('/api/health').expect(200);
      // The webhooks must still settle: they get their own answer, never 503.
      const webhook = await ctx
        .http()
        .post('/api/v1/payments/paystack/webhook')
        .send({ event: 'charge.success' })
        .expect(401);
      expect(webhook.body.code).toBe('INVALID_NOTIFICATION');
    });

    it('leaves guest pages and what they read up, and pauses replies with the guest message', async () => {
      await turnOn();
      const page = await ctx.http().get('/i/no-wedding/no-invite');
      expect(page.status).toBe(404);
      expect(page.text).not.toContain('MAINTENANCE');
      await ctx
        .http()
        .post('/api/v1/public/opened')
        .send({ token: 'a'.repeat(24), deviceId: 'device-aaaaaaaa' })
        .expect(204);

      const reply = await ctx
        .http()
        .post('/api/v1/public/rsvp')
        .send({})
        .expect(503);
      expect(reply.body).toMatchObject({
        code: 'MAINTENANCE',
        message: 'Replies are paused for a few minutes. Try again shortly.',
      });
      expect(reply.body).not.toHaveProperty('until');
      const unlock = await ctx
        .http()
        .post('/api/v1/public/unlock')
        .send({})
        .expect(503);
      expect(unlock.body.code).toBe('MAINTENANCE');
    });

    it('comes back when switched off, and clears a message left out', async () => {
      await turnOn();
      await ctx.http().get('/api/v1/music').expect(503);
      await adminPut('/maintenance', { on: false }).expect(200);
      await ctx.http().get('/api/v1/music').expect(200);
      expect(await operations('maintenance.off')).toBe(1);
      const state = await adminGet('/maintenance').expect(200);
      expect(state.body.data).toMatchObject({
        on: false,
        message: null,
        until: null,
      });
    });

    it('still works if Redis forgets, because the database is the source', async () => {
      await turnOn();
      await ctx.redis.flushdb();
      // A new instance has no memory of it either.
      const other = await createTestApp();
      try {
        const res = await other.http().get('/api/v1/music').expect(503);
        expect(res.body.code).toBe('MAINTENANCE');
      } finally {
        await other.app.close();
      }
    });

    it('refuses a message that is too long', async () => {
      await adminPut('/maintenance', {
        on: true,
        message: 'x'.repeat(161),
      }).expect(422);
      await adminPut('/maintenance', {
        on: true,
        until: 'x'.repeat(41),
      }).expect(422);
      await adminPut('/maintenance', { message: 'no switch' }).expect(422);
    });

    it('is only for platform admins', async () => {
      const user = await signInWithPhone(ctx, USER_PHONE);
      await ctx
        .http()
        .put('/api/v1/admin/maintenance')
        .set(user.auth)
        .send({ on: true })
        .expect(403);
    });
  });

  describe('the version check', () => {
    const asApp = (
      path: string,
      platform: string | undefined,
      version: string | undefined,
      who?: SignedIn,
    ) => {
      const req = ctx.http().get(path);
      if (who) void req.set(who.auth);
      if (platform) void req.set('X-Ona-Platform', platform);
      if (version) void req.set('X-Ona-App-Version', version);
      return req;
    };

    it('stops a build older than required with 426 and where to update', async () => {
      const env = ctx.app.get(CustomConfigService).env as unknown as {
        stores: { iosUrl: string };
      };
      env.stores.iosUrl = 'https://apps.apple.com/app/ona';
      await setVersions('ios', '1.4.0', '1.2.0');
      const user = await signInWithPhone(ctx, USER_PHONE);

      const old = await asApp('/api/v1/me', 'ios', '1.1.9', user).expect(426);
      expect(old.body).toMatchObject({
        success: false,
        statusCode: 426,
        code: 'UPDATE_REQUIRED',
        required: '1.2.0',
        storeUrl: 'https://apps.apple.com/app/ona',
      });
      await asApp('/api/v1/music', 'ios', '1.1.9').expect(426);
      await asApp('/api/v1/me', 'ios', '1.2.0', user).expect(200);
      await asApp('/api/v1/me', 'ios', '1.4.0', user).expect(200);
    });

    it('checks each platform on its own', async () => {
      await setVersions('ios', '1.4.0', '1.2.0');
      await asApp('/api/v1/music', 'android', '0.1.0').expect(200);
      await setVersions('android', '2.0.0', '2.0.0');
      await asApp('/api/v1/music', 'android', '1.9.9').expect(426);
      await asApp('/api/v1/music', 'ios', '1.9.9').expect(200);
    });

    it('fails open: no headers, an unreadable version, the web, or no setting', async () => {
      await setVersions('ios', '1.4.0', '1.2.0');
      await asApp('/api/v1/music', undefined, undefined).expect(200);
      await asApp('/api/v1/music', 'ios', undefined).expect(200);
      await asApp('/api/v1/music', undefined, '1.0.0').expect(200);
      await asApp('/api/v1/music', 'ios', 'beta').expect(200);
      await asApp('/api/v1/music', 'ios', '1.0').expect(200);
      await asApp('/api/v1/music', 'web', '0.0.1').expect(200);
      await asApp('/api/v1/music', 'windows', '0.0.1').expect(200);
    });

    it('lets an old build learn it is old, and sign out', async () => {
      await setVersions('ios', '1.4.0', '1.2.0');
      const user = await signInWithPhone(ctx, USER_PHONE);
      const seen = await asApp(
        '/api/v1/public/app-config?platform=ios&version=1.0.0',
        'ios',
        '1.0.0',
      ).expect(200);
      expect(seen.body.data.update.status).toBe('required');
      await asApp('/api/health', 'ios', '1.0.0').expect(200);

      const refresh = await ctx
        .http()
        .post('/api/v1/auth/refresh')
        .set('X-Ona-Platform', 'ios')
        .set('X-Ona-App-Version', '1.0.0')
        .send({ refresh: 'not-a-real-token' });
      expect(refresh.status).not.toBe(426);
      const logout = await ctx
        .http()
        .post('/api/v1/auth/logout')
        .set(user.auth)
        .set('X-Ona-Platform', 'ios')
        .set('X-Ona-App-Version', '1.0.0')
        .send({});
      expect(logout.status).not.toBe(426);
    });

    it('never stops the admin portal, which sends no version', async () => {
      await setVersions('ios', '1.4.0', '1.2.0');
      await ctx
        .http()
        .get('/api/v1/admin/app-versions')
        .set(admin.auth)
        .set('X-Ona-Platform', 'ios')
        .set('X-Ona-App-Version', '0.0.1')
        .expect(200);
    });

    it('takes a new requirement at once on the instance that set it', async () => {
      await setVersions('ios', '1.4.0', '1.0.0');
      await asApp('/api/v1/music', 'ios', '1.1.0').expect(200);
      await setVersions('ios', '1.4.0', '1.3.0');
      await asApp('/api/v1/music', 'ios', '1.1.0').expect(426);
    });

    it('lets maintenance speak first', async () => {
      await setVersions('ios', '1.4.0', '1.2.0');
      await adminPut('/maintenance', { on: true }).expect(200);
      const res = await asApp('/api/v1/music', 'ios', '1.0.0').expect(503);
      expect(res.body.code).toBe('MAINTENANCE');
    });
  });
});
