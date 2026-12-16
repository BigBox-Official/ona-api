import { randomUUID } from 'node:crypto';
import { JobsService } from '../src/shared/jobs/jobs.service';
import { EmailService } from '../src/shared/email/email.service';
import type { CustomConfigService } from '../src/shared/config/config.service';
import type { DatabaseService } from '../src/shared/database/database.service';
import type { LoggerService } from '../src/shared/logger/logger.service';
import {
  clearDatabase,
  createTestApp,
  signInAs,
  type SignedIn,
  type TestContext,
} from './support/test-app';
import { TimeHelpers } from '@utils/functions/time-utils';

const OWNER_PHONE = '+2348012345678';
const PLANNER_PHONE = '+2348011112222';
const AUNTY_PHONE = '+2348011113333';
const STRANGER_PHONE = '+2348087654321';
const BROWSER =
  'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';
const DAY = TimeHelpers.daysToMs(1);

type Body = Record<string, any>;

const pushToken = (n: number) =>
  `ExponentPushToken[test-device-${String(n).padStart(4, '0')}]`;
const hhmm = (date: Date, timezone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
const dateIn = (date: Date, timezone: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

describe('Notifications and jobs (e2e)', () => {
  let ctx: TestContext;
  let owner: SignedIn;
  let weddingId: string;
  let trad: string;
  let white: string;

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    ctx.jobs.delayed.length = 0;
    owner = await signInAs(ctx, OWNER_PHONE);
    weddingId = await createWedding(owner, 'Tolu', 'Marco');
    const invitations = await ctx.db.invitation.findMany({
      where: { weddingId },
      orderBy: { position: 'asc' },
    });
    [trad, white] = invitations.map((i) => i.id);
    await publish(trad);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await ctx.app.close();
  });

  async function createWedding(
    as: SignedIn,
    nameA: string,
    nameB: string,
    events?: Body[],
  ) {
    const res = await ctx
      .http()
      .post('/api/v1/weddings')
      .set(as.auth)
      .send({
        nameA,
        nameB,
        timezone: 'Africa/Lagos',
        events: events ?? [
          { kind: 'traditional', date: '2027-06-11' },
          { kind: 'white', date: '2027-06-12' },
        ],
      })
      .expect(201);
    return res.body.data.id as string;
  }

  async function publish(invitationId: string, replyBy = '2027-05-01') {
    const draft = await ctx
      .http()
      .get(`/api/v1/invitations/${invitationId}/draft`)
      .set(owner.auth)
      .expect(200);
    const content = draft.body.data.content as Body;
    await ctx
      .http()
      .put(`/api/v1/invitations/${invitationId}/draft`)
      .set(owner.auth)
      .send({
        ...content,
        where: { ...content.where, venue: 'The Gardens' },
        rsvp: { ...content.rsvp, replyBy },
      })
      .expect(200);
    await ctx
      .http()
      .post(`/api/v1/invitations/${invitationId}/publish`)
      .set(owner.auth)
      .expect(200);
  }

  const settings = (body: Body, as = owner, wedding = weddingId) =>
    ctx
      .http()
      .put(`/api/v1/weddings/${wedding}/notifications`)
      .set(as.auth)
      .send(body);

  const registerPush = (as: SignedIn, token: string) =>
    ctx
      .http()
      .post('/api/v1/me/push-tokens')
      .set(as.auth)
      .send({ token })
      .expect(204);

  const addParty = async (body: Body, as = owner) =>
    (
      await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/parties`)
        .set(as.auth)
        .send({ invitationIds: [trad], ...body })
        .expect(201)
    ).body.data as Body;

  const reply = (token: string, members: Body[], response = 'attending') =>
    ctx
      .http()
      .post('/api/v1/public/rsvp')
      .set('user-agent', BROWSER)
      .send({ token, response, members })
      .expect(200);

  const pushesTo = (token: string) =>
    ctx.push.sent.filter((m) => m.to === token);

  async function helper(
    role: 'planner' | 'contributor',
    phone: string,
    rules: Body = {},
  ) {
    const res = await ctx
      .http()
      .post(`/api/v1/weddings/${weddingId}/members`)
      .set(owner.auth)
      .send({
        role,
        displayName: role === 'contributor' ? 'Aunty Funmi' : 'Planner',
        phone,
        ...(role === 'contributor' && {
          allowedInvitationIds: [trad],
          ...rules,
        }),
      })
      .expect(201);
    const user = await signInAs(ctx, phone);
    await ctx
      .http()
      .post('/api/v1/members/join')
      .set(user.auth)
      .send({ token: (res.body.data.inviteUrl as string).split('/').at(-1) })
      .expect(200);
    // New members start on the daily digest; these tests are about each reply.
    await settings({ frequency: 'every' }, user);
    return user;
  }

  describe('settings and devices', () => {
    it('starts from sensible defaults and changes only what is sent', async () => {
      const first = await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}/notifications`)
        .set(owner.auth)
        .expect(200);
      expect(first.body.data).toEqual({
        frequency: 'daily',
        approvals: true,
        helpers: true,
        reminders: true,
        push: true,
        email: false,
        quietFrom: null,
        quietTo: null,
        timezone: null,
      });

      const changed = await settings({
        frequency: 'daily',
        email: true,
        quietFrom: '22:00',
        quietTo: '07:00',
        timezone: 'Europe/London',
      }).expect(200);
      expect(changed.body.data).toMatchObject({
        frequency: 'daily',
        email: true,
        push: true,
        quietFrom: '22:00',
        timezone: 'Europe/London',
      });
      const again = await settings({ helpers: false }).expect(200);
      expect(again.body.data).toMatchObject({
        frequency: 'daily',
        helpers: false,
        quietTo: '07:00',
      });

      const half = await settings({ quietFrom: null }).expect(422);
      expect(half.body.message).toBe(
        'Set when quiet hours start and end, or neither.',
      );
      await settings({ quietFrom: null, quietTo: null }).expect(200);
      await settings({ quietFrom: '25:00' }).expect(422);
      const bad = await settings({ frequency: 'hourly' }).expect(422);
      expect(bad.body.message).toBe(
        'Choose every reply, a daily digest, a weekly digest or milestones.',
      );
      await settings({ frequency: 'weekly' }).expect(200);

      const stranger = await signInAs(ctx, STRANGER_PHONE);
      await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}/notifications`)
        .set(stranger.auth)
        .expect(404);
    });

    it('pushes to signed-in devices only, and forgets uninstalled ones', async () => {
      await registerPush(owner, pushToken(1));
      await settings({ frequency: 'every' });
      await ctx
        .http()
        .post('/api/v1/me/push-tokens')
        .set(owner.auth)
        .send({ token: 'not-a-token' })
        .expect(422);
      const party = await addParty({
        name: 'Okafor',
        members: [{ name: 'Amara Okafor' }],
      });
      await reply(party.invitations[0].token, [{ name: 'Amara Okafor' }]);
      expect(pushesTo(pushToken(1))).toHaveLength(1);

      // The app was uninstalled: Expo says so, and the token goes.
      ctx.push.gone.add(pushToken(1));
      await reply(
        party.invitations[0].token,
        [{ name: 'Amara Okafor' }],
        'declined',
      );
      expect(await ctx.db.pushToken.count()).toBe(0);

      // A signed-out device gets nothing.
      await registerPush(owner, pushToken(2));
      await ctx.http().post('/api/v1/auth/logout').set(owner.auth).expect(204);
      const sent = ctx.push.sent.length;
      await reply(party.invitations[0].token, [{ name: 'Amara Okafor' }]);
      expect(ctx.push.sent).toHaveLength(sent);
    });
  });

  describe('as it happens', () => {
    it('tells hosts about each reply, and a helper only about their own guests', async () => {
      await registerPush(owner, pushToken(1));
      await settings({ frequency: 'every' });
      const planner = await helper('planner', PLANNER_PHONE);
      await registerPush(planner, pushToken(2));
      await settings({ frequency: 'daily' }, planner);
      const aunty = await helper('contributor', AUNTY_PHONE);
      await registerPush(aunty, pushToken(3));
      const email = vi.spyOn(ctx.app.get(EmailService), 'send');
      await settings({ email: true });
      await ctx.db.user.update({
        where: { id: owner.userId },
        data: { email: 'tolu@example.com' },
      });

      const hosts = await addParty({
        name: 'Okafor family',
        allowance: 1,
        members: [{ name: 'Amara Okafor' }],
      });
      await reply(hosts.invitations[0].token, [
        { name: 'Amara Okafor' },
        { name: 'Chidi' },
      ]);
      expect(pushesTo(pushToken(1)).at(-1)).toMatchObject({
        title: 'Tolu & Marco',
        body: 'Okafor family is coming to the Traditional · party of 2',
        // The wedding too, so tapping it can switch wedding first.
        data: { path: `/weddings/${weddingId}/parties/${hosts.id}`, weddingId },
      });
      expect(email).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'tolu@example.com',
          // The email leads with the news; the couple is in the eyebrow.
          subject: 'Okafor family is coming · party of 2',
          html: expect.stringContaining('Attending · 2'),
        }),
      );
      expect(pushesTo(pushToken(2))).toHaveLength(0); // the planner chose the digest
      expect(pushesTo(pushToken(3))).toHaveLength(0); // not Aunty's guest

      const hers = await addParty({ name: 'Bisi' }, aunty);
      await reply(hers.invitations[0].token, [{ name: 'Bisi' }], 'declined');
      expect(pushesTo(pushToken(3)).at(-1)?.body).toBe(
        'Bisi can’t make the Traditional',
      );
      await reply(hers.invitations[0].token, [{ name: 'Bisi' }]);
      expect(pushesTo(pushToken(1)).at(-1)?.body).toBe(
        'Bisi changed their reply: now coming to the Traditional',
      );
    });

    it('holds notifications until quiet hours end', async () => {
      await registerPush(owner, pushToken(1));
      await settings({ frequency: 'every' });
      const now = new Date();
      await settings({
        timezone: 'Africa/Lagos',
        quietFrom: hhmm(
          new Date(now.getTime() - TimeHelpers.hoursToMs(1)),
          'Africa/Lagos',
        ),
        quietTo: hhmm(
          new Date(now.getTime() + TimeHelpers.hoursToMs(1)),
          'Africa/Lagos',
        ),
      });
      const party = await addParty({
        name: 'Okafor',
        members: [{ name: 'Amara Okafor' }],
      });
      await reply(party.invitations[0].token, [{ name: 'Amara Okafor' }]);

      expect(pushesTo(pushToken(1))).toHaveLength(0);
      const held = ctx.jobs.delayed.find((j) => j.name === 'notify:deliver');
      expect(held?.delay).toBeGreaterThan(TimeHelpers.minuteToMs(55));
      expect(held?.delay).toBeLessThanOrEqual(TimeHelpers.minuteToMs(61));
    });

    it('sends milestones once each, to hosts who chose them', async () => {
      await registerPush(owner, pushToken(1));
      await settings({ frequency: 'milestones' });
      const parties = [];
      for (const name of ['A', 'B', 'C', 'D'])
        parties.push(await addParty({ name, members: [{ name }] }));

      await reply(parties[0].invitations[0].token, [{ name: 'A' }]);
      await reply(parties[0].invitations[0].token, [{ name: 'A' }], 'declined'); // a change, not a new reply
      await reply(parties[1].invitations[0].token, [{ name: 'B' }]);
      expect(pushesTo(pushToken(1)).map((m) => m.body)).toEqual([
        'A quarter of your guests have replied to the Traditional (1 of 4).',
        'Half your guests have replied to the Traditional (2 of 4).',
      ]);
    });

    it('asks hosts to approve a helper’s guest, then tells the helper', async () => {
      await registerPush(owner, pushToken(1));
      await settings({ frequency: 'every' });
      const aunty = await helper('contributor', AUNTY_PHONE, {
        requiresApproval: true,
      });
      await registerPush(aunty, pushToken(3));

      const bisi = await addParty({ name: 'Bisi' }, aunty);
      expect(pushesTo(pushToken(1)).map((m) => m.body)).toEqual([
        'Aunty Funmi joined',
        'Aunty Funmi added Bisi.',
        'Bisi is waiting for your OK (from Aunty Funmi).',
      ]);
      await ctx
        .http()
        .post(`/api/v1/parties/${bisi.id}/approve`)
        .set(owner.auth)
        .expect(200);
      expect(pushesTo(pushToken(3)).at(-1)?.body).toBe(
        'Tolu & Marco approved Bisi. You can send their link now.',
      );

      // Switched off, they don't come.
      await settings({ approvals: false, helpers: false });
      await addParty({ name: 'Segun' }, aunty);
      expect(pushesTo(pushToken(1))).toHaveLength(3);
    });

    it('asks hosts to approve an open-link reply', async () => {
      await registerPush(owner, pushToken(1));
      const link = await ctx
        .http()
        .post(`/api/v1/invitations/${trad}/open-links`)
        .set(owner.auth)
        .send({ label: 'Church group', requiresApproval: true })
        .expect(201);
      await ctx
        .http()
        .post('/api/v1/public/rsvp')
        .set('user-agent', BROWSER)
        .send({
          openLinkCode: link.body.data.code,
          response: 'attending',
          members: [{ name: 'Zainab Ali' }],
          contact: { phone: '+2348039998888' },
        })
        .expect(200);
      expect(pushesTo(pushToken(1)).map((m) => m.body)).toContain(
        'Zainab Ali is waiting for your OK (from Church group).',
      );
    });
  });

  describe('on a clock', () => {
    it('emails the evening digest too when the email switch is on', async () => {
      await ctx.db.user.update({
        where: { id: owner.userId },
        data: { email: 'tolu@example.com' },
      });
      const email = vi.spyOn(ctx.app.get(EmailService), 'send');
      await settings({
        frequency: 'daily',
        email: true,
        push: false,
        timezone: 'Africa/Lagos',
      });
      const a = await addParty({
        name: 'Okafor',
        members: [{ name: 'Amara' }],
      });
      await reply(a.invitations[0].token, [{ name: 'Amara' }]);
      const sevenPmLagos = new Date();
      sevenPmLagos.setUTCHours(18, 10, 0, 0);
      await ctx.jobs.run('notify:digest', { now: sevenPmLagos.toISOString() });
      await ctx.jobs.run('notify:digest', { now: sevenPmLagos.toISOString() });
      const sent = email.mock.calls.filter(
        ([m]) => m.subject === 'Today’s replies',
      );
      expect(sent).toHaveLength(1);
      expect(sent[0][0].html).toContain('Tolu &amp; Marco');
      expect(sent[0][0].html).toContain('Daily digest');
    });

    it('sends one evening digest for all of a person’s weddings', async () => {
      await registerPush(owner, pushToken(1));
      await settings({ frequency: 'daily', timezone: 'Africa/Lagos' });
      const second = await createWedding(owner, 'Ada', 'Ben', [
        { kind: 'civil', date: '2027-08-01' },
      ]);
      await settings({ frequency: 'daily' }, owner, second);
      const civil = (
        await ctx.db.invitation.findFirstOrThrow({
          where: { weddingId: second },
        })
      ).id;
      await publish(civil);

      const a = await addParty({
        name: 'Okafor',
        members: [{ name: 'Amara' }],
      });
      const b = await addParty({ name: 'Bello', members: [{ name: 'Kemi' }] });
      await reply(a.invitations[0].token, [{ name: 'Amara' }]);
      await reply(b.invitations[0].token, [{ name: 'Kemi' }], 'declined');
      const ada = (
        await ctx
          .http()
          .post(`/api/v1/weddings/${second}/parties`)
          .set(owner.auth)
          .send({ name: 'Eze', invitationIds: [civil] })
          .expect(201)
      ).body.data as Body;
      await reply(ada.invitations[0].token, [{ name: 'Eze' }]);
      expect(pushesTo(pushToken(1))).toHaveLength(0); // nothing until the evening

      const sevenPmLagos = new Date();
      sevenPmLagos.setUTCHours(18, 10, 0, 0); // 19:10 in Lagos
      await ctx.jobs.run('notify:digest', {
        now: new Date(
          sevenPmLagos.getTime() - TimeHelpers.hoursToMs(3),
        ).toISOString(),
      });
      expect(pushesTo(pushToken(1))).toHaveLength(0); // 16:10: not yet

      await ctx.jobs.run('notify:digest', { now: sevenPmLagos.toISOString() });
      await ctx.jobs.run('notify:digest', { now: sevenPmLagos.toISOString() });
      const digests = pushesTo(pushToken(1));
      expect(digests).toHaveLength(1);
      expect(digests[0].title).toBe('Today’s replies');
      expect(digests[0].body.split('\n').sort()).toEqual([
        'Ada & Ben: 1 coming',
        'Tolu & Marco: 1 coming, 1 can’t make it',
      ]);
      // About several weddings: it opens the list, with no wedding to switch to.
      expect(digests[0].data).toEqual({ path: '/' });
    });

    it('sends the weekly digest on Monday morning, once, to members who chose weekly', async () => {
      await ctx.db.user.update({
        where: { id: owner.userId },
        data: { email: 'tolu@example.com' },
      });
      const email = vi.spyOn(ctx.app.get(EmailService), 'send');
      await settings({
        frequency: 'weekly',
        email: true,
        push: false,
        timezone: 'Africa/Lagos',
      });
      const a = await addParty({
        name: 'Okafor',
        members: [{ name: 'Amara' }],
      });
      await reply(a.invitations[0].token, [{ name: 'Amara' }]);

      // The latest Monday at 09:10 in Lagos (08:10 UTC).
      const monday = new Date();
      monday.setUTCHours(8, 10, 0, 0);
      while (monday.getUTCDay() !== 1) {
        monday.setUTCDate(monday.getUTCDate() - 1);
      }
      const tuesday = new Date(monday.getTime() + TimeHelpers.daysToMs(1));
      await ctx.jobs.run('notify:weekly', { now: tuesday.toISOString() });
      expect(
        email.mock.calls.filter(([m]) => m.subject.startsWith('Your week')),
      ).toHaveLength(0); // not a Monday

      await ctx.jobs.run('notify:weekly', { now: monday.toISOString() });
      await ctx.jobs.run('notify:weekly', { now: monday.toISOString() });
      const weekly = email.mock.calls.filter(([m]) =>
        m.subject.startsWith('Your week'),
      );
      expect(weekly).toHaveLength(1);
      expect(weekly[0][0].subject).toBe('Your week: 1 reply across 1 wedding');
      expect(weekly[0][0].html).toContain('1 coming');
      expect(weekly[0][0].html).toContain('Weekly digest');
    });

    it('does not send the Monday email to members on the daily digest', async () => {
      await ctx.db.user.update({
        where: { id: owner.userId },
        data: { email: 'tolu@example.com' },
      });
      const email = vi.spyOn(ctx.app.get(EmailService), 'send');
      await settings({
        frequency: 'daily',
        email: true,
        timezone: 'Africa/Lagos',
      });
      const a = await addParty({
        name: 'Okafor',
        members: [{ name: 'Amara' }],
      });
      await reply(a.invitations[0].token, [{ name: 'Amara' }]);
      const monday = new Date();
      monday.setUTCHours(8, 10, 0, 0);
      while (monday.getUTCDay() !== 1) {
        monday.setUTCDate(monday.getUTCDate() - 1);
      }
      await ctx.jobs.run('notify:weekly', { now: monday.toISOString() });
      expect(
        email.mock.calls.filter(([m]) => m.subject.startsWith('Your week')),
      ).toHaveLength(0);
    });

    it('sends the weekly digest to push too when it is on', async () => {
      await registerPush(owner, pushToken(1));
      await settings({ frequency: 'weekly', timezone: 'Africa/Lagos' });
      const a = await addParty({
        name: 'Okafor',
        members: [{ name: 'Amara' }],
      });
      await reply(a.invitations[0].token, [{ name: 'Amara' }]);
      const monday = new Date();
      monday.setUTCHours(8, 10, 0, 0);
      while (monday.getUTCDay() !== 1) {
        monday.setUTCDate(monday.getUTCDate() - 1);
      }
      await ctx.jobs.run('notify:weekly', { now: monday.toISOString() });
      expect(pushesTo(pushToken(1)).map((m) => m.title)).toEqual(['Your week']);
    });

    it('reminds hosts three days before the reply-by date, and on the day, once each', async () => {
      await registerPush(owner, pushToken(1));
      const morning = new Date();
      morning.setUTCHours(9, 30, 0, 0); // 10:30 in Lagos
      const today = dateIn(morning, 'Africa/Lagos');
      const inThree = new Date(Date.parse(`${today}T00:00:00Z`) + 3 * DAY)
        .toISOString()
        .slice(0, 10);
      await publish(white, inThree);
      await addParty({ name: 'Okafor', invitationIds: [white] });
      await addParty({ name: 'Bello', invitationIds: [white] });

      await ctx.jobs.run('notify:reply-by', { now: morning.toISOString() });
      await ctx.jobs.run('notify:reply-by', { now: morning.toISOString() });
      expect(pushesTo(pushToken(1)).map((m) => m.body)).toEqual([
        '3 days to the reply-by date for the White wedding. 2 parties haven’t replied.',
      ]);

      const dueDay = new Date(morning.getTime() + 3 * DAY);
      await ctx.jobs.run('notify:reply-by', { now: dueDay.toISOString() });
      expect(pushesTo(pushToken(1)).at(-1)?.body).toBe(
        'Replies for the White wedding are due today. 2 parties haven’t replied.',
      );
      expect(pushesTo(pushToken(1))).toHaveLength(2);
    });
  });

  describe('guest data retention', () => {
    // Events on 11 and 12 June 2027, kept three months: deleted on 12 September 2027.
    const at = (date: string) => ({ now: `${date}T08:00:00Z` });

    beforeEach(async () => {
      await ctx
        .http()
        .patch(`/api/v1/weddings/${weddingId}`)
        .set(owner.auth)
        .send({ retention: 'three_months' })
        .expect(200);
      await ctx.db.user.update({
        where: { id: owner.userId },
        data: { email: 'tolu@example.com' },
      });
      await registerPush(owner, pushToken(1));
      await addParty({
        name: 'Okafor',
        phone: '+2348031234567',
        members: [{ name: 'Amara Okafor' }],
      });
    });

    const purgeAt = async () =>
      (
        await ctx
          .http()
          .get(`/api/v1/weddings/${weddingId}`)
          .set(owner.auth)
          .expect(200)
      ).body.data.purgeAt as string | null;

    it('reminds the couple 30 and 7 days before, then emails the list and deletes the guests', async () => {
      // The Home banner's date: the last event plus three months.
      expect(await purgeAt()).toBe('2027-09-12');
      const email = vi.spyOn(ctx.app.get(EmailService), 'send');
      await ctx.jobs.run('maintenance:retention', at('2027-08-01'));
      expect(pushesTo(pushToken(1))).toHaveLength(0);

      await ctx.jobs.run('maintenance:retention', at('2027-08-14'));
      await ctx.jobs.run('maintenance:retention', at('2027-08-15'));
      expect(pushesTo(pushToken(1)).map((m) => m.body)).toEqual([
        'Your guest list will be deleted on Sunday, 12 September 2027 (in 29 days). Download it now, or choose Keep in Privacy & data.',
      ]);
      // Tapping it opens that wedding's Home, where the banner is.
      expect(pushesTo(pushToken(1))[0].data).toEqual({
        path: `/weddings/${weddingId}`,
        weddingId,
      });
      // Reminders go by email too, whatever the switches: this can't be undone.
      expect(email).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'tolu@example.com' }),
      );

      await ctx.jobs.run('maintenance:retention', at('2027-09-06'));
      expect(pushesTo(pushToken(1)).at(-1)?.body).toContain('(in 6 days)');
      expect(await ctx.db.party.count()).toBe(1);

      email.mockClear();
      await ctx.db.nudgeLog.create({
        data: {
          userId: owner.userId,
          weddingId,
          stage: 'b',
          step: 'ask',
          answer: 'confusing',
          detail: 'Could not find the date step',
        },
      });
      await ctx.jobs.run('maintenance:retention', at('2027-09-12'));
      expect(await ctx.db.party.count({ where: { weddingId } })).toBe(0);
      // A comment can name people: it goes with the guests, the answer stays.
      expect(await ctx.db.nudgeLog.findFirstOrThrow()).toMatchObject({
        answer: 'confusing',
        detail: null,
      });
      const sent = email.mock.calls.find(
        ([message]) => message.subject === 'Your guest list for Tolu & Marco',
      )?.[0];
      expect(sent?.to).toBe('tolu@example.com');
      expect(sent?.attachments?.[0]).toMatchObject({
        filename: 'tolu-marco-guests.csv',
        contentType: 'text/csv; charset=utf-8',
      });
      expect(sent?.attachments?.[0].content).toContain(
        'Okafor,Amara Okafor,,+2348031234567',
      );
      expect(
        await ctx.db.auditLog.findFirst({
          where: { action: 'retention_purge' },
        }),
      ).toMatchObject({
        meta: { parties: 1, emailedTo: 1 },
      });
      // The wedding and its invitations stay, with an anonymous summary.
      const wedding = await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}`)
        .set(owner.auth)
        .expect(200);
      expect(wedding.body.data.guestSummary).toMatchObject({
        guestsDeletedOn: expect.any(String),
        events: [
          {
            invitationId: trad,
            label: 'Traditional',
            partiesInvited: 1,
            partiesAttending: 0,
            peopleComing: 0,
          },
          { invitationId: white, label: 'White wedding', partiesInvited: 0 },
        ],
        topSongs: [],
      });
      expect(JSON.stringify(wedding.body.data.guestSummary)).not.toMatch(
        /Okafor|234/,
      );
      // Nothing left to delete.
      expect(wedding.body.data.purgeAt).toBeNull();
    });

    it('tries again tomorrow if the email fails, and deletes nothing until it works', async () => {
      const email = vi
        .spyOn(ctx.app.get(EmailService), 'send')
        .mockRejectedValueOnce(new Error('down'));
      await ctx.jobs.run('maintenance:retention', at('2027-09-12'));
      expect(await ctx.db.party.count()).toBe(1);
      await ctx.jobs.run('maintenance:retention', at('2027-09-13'));
      expect(await ctx.db.party.count()).toBe(0);
      expect(email).toHaveBeenCalledTimes(2);
    });

    it('deletes anyway after 7 days of failed emails, and says no copy was sent', async () => {
      vi.spyOn(ctx.app.get(EmailService), 'send').mockRejectedValue(
        new Error('down'),
      );
      for (const day of ['12', '13', '14', '15', '16', '17', '18']) {
        await ctx.jobs.run('maintenance:retention', at(`2027-09-${day}`));
        expect(await ctx.db.party.count(), day).toBe(1);
      }
      await ctx.jobs.run('maintenance:retention', at('2027-09-19'));
      expect(await ctx.db.party.count()).toBe(0);
      expect(pushesTo(pushToken(1)).at(-1)?.body).toBe(
        'Your guest list was deleted as planned. We couldn’t email you a copy.',
      );
      expect(
        await ctx.db.auditLog.findFirst({
          where: { action: 'retention_purge' },
        }),
      ).toMatchObject({
        meta: { parties: 1, emailedTo: 0, overdueDays: 7 },
      });
    });

    it('never deletes with "Keep", or while an event still has no date', async () => {
      await ctx
        .http()
        .patch(`/api/v1/weddings/${weddingId}`)
        .set(owner.auth)
        .send({ retention: 'keep' })
        .expect(200);
      expect(await purgeAt()).toBeNull();
      await ctx.jobs.run('maintenance:retention', at('2030-01-01'));
      expect(await ctx.db.party.count()).toBe(1);

      await ctx
        .http()
        .patch(`/api/v1/weddings/${weddingId}`)
        .set(owner.auth)
        .send({ retention: 'three_months' })
        .expect(200);
      await ctx
        .http()
        .patch(`/api/v1/invitations/${white}`)
        .set(owner.auth)
        .send({ noDateYet: true })
        .expect(200);
      expect(await purgeAt()).toBeNull();
      await ctx.jobs.run('maintenance:retention', at('2030-01-01'));
      expect(await ctx.db.party.count()).toBe(1);
      expect(pushesTo(pushToken(1))).toHaveLength(0);
    });
  });

  describe('clean-up', () => {
    it('deletes removed guests after 30 days, not before', async () => {
      const old = await addParty({ name: 'Old' });
      const recent = await addParty({ name: 'Recent' });
      await ctx.db.party.update({
        where: { id: old.id },
        data: { deletedAt: new Date(Date.now() - 31 * DAY) },
      });
      await ctx.db.party.update({
        where: { id: recent.id },
        data: { deletedAt: new Date(Date.now() - 5 * DAY) },
      });
      await ctx.jobs.run('maintenance:purge-removed-parties');
      expect(
        (await ctx.db.party.findMany({ select: { name: true } })).map(
          (p) => p.name,
        ),
      ).toEqual(['Recent']);
    });

    it('purges accounts deleted more than 30 days ago', async () => {
      const gone = await signInAs(ctx, STRANGER_PHONE);
      await ctx
        .http()
        .delete('/api/v1/me')
        .set(gone.auth)
        .send({ confirm: 'DELETE' })
        .expect(204);
      await ctx.jobs.run('maintenance:purge-accounts', {
        now: new Date(Date.now() + 31 * DAY).toISOString(),
      });
      expect(
        await ctx.db.user.findUniqueOrThrow({ where: { id: gone.userId } }),
      ).toMatchObject({ phone: null, purgedAt: expect.any(Date) });
    });
  });

  describe('download everything', () => {
    it('gives the account holder everything, with the guests they can see', async () => {
      await addParty({
        name: 'Okafor',
        phone: '+2348031234567',
        members: [{ name: 'Amara Okafor' }],
      });
      const aunty = await helper('contributor', AUNTY_PHONE);
      await addParty({ name: 'Bisi' }, aunty);

      const res = await ctx
        .http()
        .get('/api/v1/me/export')
        .set(owner.auth)
        .buffer(true)
        .parse((r, done) => {
          let text = '';
          r.setEncoding('utf8');
          r.on('data', (c: string) => (text += c));
          r.on('end', () => done(null, text));
        })
        .expect(200);
      expect(res.headers['content-disposition']).toMatch(
        /^attachment; filename="ona-export-\d{4}-\d{2}-\d{2}\.json"$/,
      );
      const data = JSON.parse(res.body as string) as Body;
      expect(data.account).toMatchObject({ phone: OWNER_PHONE });
      expect(data.signInMethods).toMatchObject([
        { provider: 'apple', subject: `test-${OWNER_PHONE}` },
      ]);
      expect(data.weddings[0]).toMatchObject({
        role: 'owner',
        names: { nameA: 'Tolu', nameB: 'Marco' },
      });
      expect(data.weddings[0].guests.map((g: Body) => g.name).sort()).toEqual([
        'Bisi',
        'Okafor',
      ]);
      expect(data.weddings[0].invitations).toHaveLength(2);

      const hers = JSON.parse(
        (
          await ctx
            .http()
            .get('/api/v1/me/export')
            .set(aunty.auth)
            .buffer(true)
            .parse((r, done) => {
              let text = '';
              r.setEncoding('utf8');
              r.on('data', (c: string) => (text += c));
              r.on('end', () => done(null, text));
            })
            .expect(200)
        ).body as string,
      ) as Body;
      expect(hers.weddings[0].guests.map((g: Body) => g.name)).toEqual([
        'Bisi',
      ]);
      expect(hers.weddings[0].invitations).toEqual([]);
      expect(
        await ctx.db.auditLog.count({ where: { action: 'account_export' } }),
      ).toBe(2);
    });
  });

  describe('email', () => {
    it('refuses to start in production without a provider', () => {
      const config = {
        env: { production: true, email: {} },
      } as unknown as CustomConfigService;
      const email = new EmailService(
        config,
        { log: vi.fn() } as unknown as LoggerService,
        {} as unknown as DatabaseService,
      );
      expect(() => email.onModuleInit()).toThrow(
        'No email provider is configured.',
      );
    });
  });

  describe('the queue', () => {
    it('runs jobs through BullMQ on Redis', async () => {
      const config = {
        env: {
          jobs: { mode: 'queue' },
          redis: { url: process.env.REDIS_URL as string },
        },
      } as unknown as CustomConfigService;
      const logger = {
        warn: vi.fn(),
        log: vi.fn(),
      } as unknown as LoggerService;
      const jobs = new JobsService(config, logger);
      const seen: unknown[] = [];
      let done!: () => void;
      const finished = new Promise<void>((resolve) => (done = resolve));
      jobs.register('test:echo', async (data) => {
        seen.push(data);
        done();
      });
      await jobs.onApplicationBootstrap();
      try {
        await jobs.add('test:echo', { id: randomUUID() });
        await Promise.race([
          finished,
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('timeout')), 5000),
          ),
        ]);
        expect(seen).toHaveLength(1);
      } finally {
        await jobs.onModuleDestroy();
      }
    });
  });
});
