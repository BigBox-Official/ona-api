import { randomUUID } from 'node:crypto';
import { todayIn } from '@ona-domain/guest-reply';
import { inHoldout, NUDGE_STAGES } from '@ona-domain/nudges';
import { addDays } from '@ona-domain/wedding-dates';
import { NudgeEmailsService } from '../src/shared/email/services/nudge-emails.service';
import { NudgesService } from '../src/domains/global/nudges/services/nudges.service';
import {
  clearDatabase,
  createTestApp,
  signInAs,
  type SignedIn,
  type TestContext,
} from './support/test-app';

const ZONE = 'Africa/Lagos';
type Body = Record<string, any>;

describe('Bring them back: nudge emails (e2e)', () => {
  let ctx: TestContext;
  let nudges: NudgesService;
  let send: ReturnType<typeof vi.spyOn>;
  let base: string;

  /** 10:00 in Lagos (09:00 UTC), `n` days after the day the tests started. */
  const day = (n: number, hour = 9) =>
    new Date(`${addDays(base, n)}T${String(hour).padStart(2, '0')}:00:00Z`);
  const run = (n: number, hour = 9) => nudges.run(day(n, hour));
  const steps = () =>
    send.mock.calls.map(([m]: unknown[]) => (m as Body).step as string);

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    nudges = ctx.app.get(NudgesService);
    // Nobody is held out unless a test says so.
    vi.spyOn(nudges, 'heldOut').mockReturnValue(false);
    send = vi.spyOn(ctx.app.get(NudgeEmailsService), 'send');
    send.mockResolvedValue(true);
    base = todayIn(ZONE);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await ctx.app.close();
  });

  let counter = 0;
  async function account(opts: Body = {}): Promise<SignedIn> {
    const as = await signInAs(
      ctx,
      `+23480${String(++counter).padStart(8, '0')}`,
    );
    await ctx.db.user.update({
      where: { id: as.userId },
      data: {
        email: `user${counter}@example.com`,
        name: 'Tolu Adeyemi',
        ...opts,
      },
    });
    return as;
  }

  /** A wedding with nothing published. `events` are `{ kind, date }`. */
  async function wedding(as: SignedIn, events?: Body[]) {
    const res = await ctx
      .http()
      .post('/api/v1/weddings')
      .set(as.auth)
      .send({
        nameA: 'Tolu',
        nameB: 'Marco',
        timezone: ZONE,
        events: events ?? [{ kind: 'traditional', date: addDays(base, 200) }],
      })
      .expect(201);
    const id = res.body.data.id as string;
    const invitation = await ctx.db.invitation.findFirstOrThrow({
      where: { weddingId: id },
    });
    return { id, invitation: invitation.id };
  }

  async function publish(as: SignedIn, invitationId: string, replyBy: string) {
    const draft = await ctx
      .http()
      .get(`/api/v1/invitations/${invitationId}/draft`)
      .set(as.auth)
      .expect(200);
    const content = draft.body.data.content as Body;
    await ctx
      .http()
      .put(`/api/v1/invitations/${invitationId}/draft`)
      .set(as.auth)
      .send({
        ...content,
        where: { ...content.where, venue: 'The Gardens' },
        rsvp: { ...content.rsvp, replyBy },
      })
      .expect(200);
    await ctx
      .http()
      .post(`/api/v1/invitations/${invitationId}/publish`)
      .set(as.auth)
      .expect(200);
  }

  const addGuest = async (
    as: SignedIn,
    weddingId: string,
    invitationId: string,
  ) =>
    (
      await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/parties`)
        .set(as.auth)
        .send({ name: 'Okafor', invitationIds: [invitationId] })
        .expect(201)
    ).body.data as Body;

  /** Moves the start of a stage's count to a given day. */
  const startedOn = (weddingId: string, n: number) =>
    ctx.db.$transaction([
      ctx.db.invitation.updateMany({
        where: { weddingId },
        data: { updatedAt: day(n) },
      }),
      ctx.db.wedding.update({
        where: { id: weddingId },
        data: { updatedAt: day(n) },
      }),
    ]);

  describe('stage A: an account with no wedding', () => {
    it('sends day 3, day 10 and the last email on day 30, each once, at 10:00', async () => {
      const as = await account();
      await ctx.db.user.update({
        where: { id: as.userId },
        data: { createdAt: day(0) },
      });

      await run(2);
      expect(send).not.toHaveBeenCalled();
      await run(3, 8); // 09:00 in Lagos: not yet
      expect(send).not.toHaveBeenCalled();
      await run(3);
      await run(3); // a rerun sends nothing twice
      expect(steps()).toEqual(['a1']);

      await run(9);
      expect(steps()).toEqual(['a1']);
      await run(10);
      await run(29);
      expect(steps()).toEqual(['a1', 'a2']);
      await run(30);
      expect(steps()).toEqual(['a1', 'a2', 'ask']);
      const ask = await ctx.db.nudgeLog.findFirstOrThrow({
        where: { step: 'ask' },
      });
      expect(ask.closedAt).not.toBeNull();

      // The last email closed the stage for good.
      await run(60);
      await run(120);
      expect(steps()).toEqual(['a1', 'a2', 'ask']);
    });

    it('hands over who it is for, and sends nothing when the email is not sent', async () => {
      const as = await account();
      await ctx.db.user.update({
        where: { id: as.userId },
        data: { createdAt: day(0) },
      });
      send.mockResolvedValueOnce(false);
      await run(3);
      expect(await ctx.db.nudgeLog.count()).toBe(0); // nothing recorded: tried again
      await run(4);
      expect(send).toHaveBeenCalledTimes(2);
      expect(send.mock.calls[1][0]).toMatchObject({
        stage: 'a',
        step: 'a1',
        wedding: null,
        user: { id: as.userId, email: expect.any(String) },
      });
      expect(await ctx.db.nudgeLog.count()).toBe(1);
    });

    it('is for couples with no wedding only', async () => {
      const helper = await account({ helperSignup: true, createdAt: day(0) });
      const onWedding = await account({ createdAt: day(0) });
      await wedding(onWedding);
      const off = await account({ nudgesOff: true, createdAt: day(0) });
      const gone = await account({ deletedAt: new Date(), createdAt: day(0) });
      const suspended = await account({
        suspendedAt: new Date(),
        createdAt: day(0),
      });
      const noEmail = await account({ email: null, createdAt: day(0) });
      void [helper, off, gone, suspended, noEmail];
      await run(3);
      // Only the one with a wedding is emailed, and as stage B, never A.
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0][0]).toMatchObject({
        stage: 'b',
        user: { id: onWedding.userId },
      });
    });

    it('keeps to one a week per person, and the step waits its turn', async () => {
      const as = await account();
      await ctx.db.user.update({
        where: { id: as.userId },
        data: { createdAt: day(0) },
      });
      await run(8); // day 3's email, five days late
      expect(steps()).toEqual(['a1']);
      await run(10); // day 10 is due but one went out two days ago
      expect(steps()).toEqual(['a1']);
      await run(14); // 6 days since
      expect(steps()).toEqual(['a1']);
      await run(15);
      expect(steps()).toEqual(['a1', 'a2']);
    });

    it('skips a step that is too late instead of sending it', async () => {
      const as = await account();
      await ctx.db.user.update({
        where: { id: as.userId },
        data: { createdAt: day(0) },
      });
      await run(20); // day 3 is 17 days late
      expect(send).not.toHaveBeenCalled();
      const skipped = await ctx.db.nudgeLog.findFirstOrThrow({
        where: { step: 'a1' },
      });
      expect(skipped.skipped).toBe(true);
      await run(21); // day 10 is 11 days late: still fine
      expect(steps()).toEqual(['a2']);
    });

    it('records the holdout without sending, and a holdout does not use up the week', async () => {
      const as = await account();
      await ctx.db.user.update({
        where: { id: as.userId },
        data: { createdAt: day(0) },
      });
      vi.spyOn(nudges, 'heldOut').mockReturnValue(true);
      await run(3);
      await run(10);
      await run(30);
      expect(send).not.toHaveBeenCalled();
      const rows = await ctx.db.nudgeLog.findMany({ orderBy: { step: 'asc' } });
      expect(rows.map((r) => [r.step, r.holdout])).toEqual([
        ['a1', true],
        ['a2', true],
        ['ask', true],
      ]);
    });

    it('closes after an answer that ends it, and asks again a month after "later"', async () => {
      const as = await account();
      await ctx.db.user.update({
        where: { id: as.userId },
        data: { createdAt: day(0) },
      });
      await run(3);
      await run(10);
      await run(30);
      // "Not ready yet. Remind me in a month": one more, then closed.
      await ctx.db.nudgeLog.updateMany({
        where: { step: 'ask' },
        data: { answer: 'later', answeredAt: day(31), closedAt: null },
      });
      await run(60);
      expect(steps()).toEqual(['a1', 'a2', 'ask']);
      await run(61);
      expect(steps()).toEqual(['a1', 'a2', 'ask', 'ask2']);
      await run(200);
      expect(steps()).toHaveLength(4);

      // An answer that closed the stage stops it.
      const other = await account({ createdAt: day(100) });
      await ctx.db.nudgeLog.create({
        data: {
          userId: other.userId,
          stage: 'a',
          step: 'ask',
          closedAt: day(100),
          answer: 'other',
        },
      });
      send.mockClear();
      await run(103);
      expect(send).not.toHaveBeenCalled();
    });
  });

  describe('stage B: a wedding with nothing published', () => {
    it('counts from the last edit: day 3, then day 30 and day 60 from the edit', async () => {
      const as = await account();
      const { id } = await wedding(as, [{ kind: 'traditional' }]);
      await startedOn(id, 0);
      await run(3);
      expect(steps()).toEqual(['b1']);
      expect(send.mock.calls[0][0]).toMatchObject({
        stage: 'b',
        wedding: { id, nameA: 'Tolu', nameB: 'Marco' },
      });

      // An edit starts the count again: day 30 is 30 days after it.
      await startedOn(id, 20);
      await run(30);
      await run(49);
      expect(steps()).toEqual(['b1']);
      await run(50);
      expect(steps()).toEqual(['b1', 'b30']);
      await run(80);
      expect(steps()).toEqual(['b1', 'b30', 'b60']);
      // No date: the last email comes 14 days after the final one.
      await run(93);
      expect(steps()).toEqual(['b1', 'b30', 'b60']);
      await run(94);
      expect(steps()).toEqual(['b1', 'b30', 'b60', 'ask']);
      await run(300);
      expect(steps()).toHaveLength(4);
    });

    it('sends to the owner and co-hosts, each once', async () => {
      const owner = await account();
      const { id } = await wedding(owner, [{ kind: 'traditional' }]);
      await startedOn(id, 0);
      const cohost = await account();
      await ctx.db.weddingMember.create({
        data: {
          weddingId: id,
          userId: cohost.userId,
          role: 'cohost',
          displayName: 'Marco',
          joinedAt: new Date(),
          inviteTokenHash: randomUUID(),
        },
      });
      const planner = await account();
      await ctx.db.weddingMember.create({
        data: {
          weddingId: id,
          userId: planner.userId,
          role: 'planner',
          displayName: 'Planner',
          joinedAt: new Date(),
          inviteTokenHash: randomUUID(),
        },
      });
      await run(3);
      expect(send).toHaveBeenCalledTimes(2);
      const to = send.mock.calls
        .map(([m]: unknown[]) => (m as Body).user.id)
        .sort();
      expect(to).toEqual([owner.userId, cohost.userId].sort());
    });

    it('sends 12 weeks before the first event, and skips day 30 and 60 that would land after it', async () => {
      const as = await account();
      // 12 weeks before is day 16.
      const { id } = await wedding(as, [
        { kind: 'traditional', date: addDays(base, 100) },
      ]);
      await startedOn(id, 0);
      await run(3);
      await run(16);
      expect(steps()).toEqual(['b1', 'b2']);
      await run(29);
      expect(steps()).toEqual(['b1', 'b2']);
      await run(30); // 14 days after the final one
      expect(steps()).toEqual(['b1', 'b2', 'ask']);
    });

    it('keeps day 30 when it lands before the 12-weeks email', async () => {
      const as = await account();
      // 12 weeks before is day 46: day 30 fits, day 60 would land after it.
      const { id } = await wedding(as, [
        { kind: 'traditional', date: addDays(base, 130) },
      ]);
      await startedOn(id, 0);
      await run(3);
      await run(30);
      await run(46);
      expect(steps()).toEqual(['b1', 'b30', 'b2']);
      await run(60);
      expect(steps()).toEqual(['b1', 'b30', 'b2', 'ask']);
    });

    it('sends the date email at the next step when the wedding is already under 12 weeks away', async () => {
      const as = await account();
      const { id } = await wedding(as, [
        { kind: 'traditional', date: addDays(base, 50) },
      ]);
      await startedOn(id, 0);
      await run(3);
      await run(29);
      expect(steps()).toEqual(['b1']);
      await run(30);
      expect(steps()).toEqual(['b1', 'b2']);
      await run(44);
      expect(steps()).toEqual(['b1', 'b2', 'ask']);
    });

    it('sends nothing on or after the wedding day', async () => {
      const as = await account();
      const { id } = await wedding(as, [
        { kind: 'traditional', date: addDays(base, 20) },
      ]);
      await startedOn(id, 0);
      await run(20);
      await run(25);
      expect(send).not.toHaveBeenCalled();
    });

    it('leaves suspended and deleted weddings alone', async () => {
      const as = await account();
      const a = await wedding(as, [{ kind: 'traditional' }]);
      const b = await wedding(as, [{ kind: 'traditional' }]);
      await startedOn(a.id, 0);
      await startedOn(b.id, 0);
      await ctx.db.wedding.update({
        where: { id: a.id },
        data: { suspendedAt: day(0) },
      });
      await ctx.db.wedding.update({
        where: { id: b.id },
        data: { deletedAt: day(0) },
      });
      await run(3);
      expect(send).not.toHaveBeenCalled();
    });

    it('holds back during quiet hours, then sends the next morning', async () => {
      const as = await account();
      const { id } = await wedding(as, [{ kind: 'traditional' }]);
      await startedOn(id, 0);
      const member = await ctx.db.weddingMember.findFirstOrThrow({
        where: { weddingId: id, userId: as.userId },
      });
      await ctx.db.notificationSettings.create({
        data: { memberId: member.id, quietFrom: '09:00', quietTo: '11:00' },
      });
      await run(3);
      expect(send).not.toHaveBeenCalled();
      await ctx.db.notificationSettings.update({
        where: { memberId: member.id },
        data: { quietFrom: null, quietTo: null },
      });
      await run(4);
      expect(steps()).toEqual(['b1']);
    });
  });

  describe('stages C and D', () => {
    it('C: publishes, no guests: day 3 (by device), day 10, then the last on day 30', async () => {
      const as = await account();
      const { id, invitation } = await wedding(as);
      await publish(as, invitation, addDays(base, 150));
      await ctx.db.invitationVersion.updateMany({
        where: { invitationId: invitation },
        data: { publishedAt: day(0) },
      });
      await run(3);
      expect(send.mock.calls[0][0]).toMatchObject({
        stage: 'c',
        step: 'c1',
        usesApp: true,
      });
      await run(10);
      await run(30);
      expect(steps()).toEqual(['c1', 'c2', 'ask']);
    });

    it('C: a web-only account is told so', async () => {
      const as = await account();
      const { id, invitation } = await wedding(as);
      await publish(as, invitation, addDays(base, 150));
      await ctx.db.invitationVersion.updateMany({
        where: { invitationId: invitation },
        data: { publishedAt: day(0) },
      });
      await ctx.db.session.updateMany({
        where: { userId: as.userId },
        data: { platform: 'web' },
      });
      void id;
      await run(3);
      expect(send.mock.calls[0][0]).toMatchObject({
        step: 'c1',
        usesApp: false,
      });
    });

    it('moves from C to D when the first guest is added, and counts again from then', async () => {
      const as = await account();
      const { id, invitation } = await wedding(as);
      await publish(as, invitation, addDays(base, 150));
      await ctx.db.invitationVersion.updateMany({
        where: { invitationId: invitation },
        data: { publishedAt: day(0) },
      });
      await run(3);
      expect(steps()).toEqual(['c1']);

      const guest = await addGuest(as, id, invitation);
      await ctx.db.party.update({
        where: { id: guest.id as string },
        data: { createdAt: day(4) },
      });
      await run(10); // C's day 10 is gone: D counts from the guest, day 5 is day 9
      expect(steps()).toEqual(['c1', 'd1']);
      expect(send.mock.calls[1][0]).toMatchObject({ stage: 'd', step: 'd1' });
    });

    it('D: day 5, then when the reply-by date is 24 days away, then the last on day 30', async () => {
      const as = await account();
      const { id, invitation } = await wedding(as);
      await publish(as, invitation, addDays(base, 40)); // 24 days before it is day 16
      const guest = await addGuest(as, id, invitation);
      await ctx.db.party.update({
        where: { id: guest.id as string },
        data: { createdAt: day(0) },
      });
      await run(5);
      await run(15);
      expect(steps()).toEqual(['d1']);
      await run(16);
      expect(steps()).toEqual(['d1', 'd2']);
      expect(send.mock.calls[1][0]).toMatchObject({
        replyByDate: addDays(base, 40),
      });
      await run(30);
      expect(steps()).toEqual(['d1', 'd2', 'ask']);
    });

    it('D: the last email waits behind a reply-by email that has not come yet', async () => {
      const as = await account();
      const { id, invitation } = await wedding(as);
      await publish(as, invitation, addDays(base, 100)); // d2 on day 76
      const guest = await addGuest(as, id, invitation);
      await ctx.db.party.update({
        where: { id: guest.id as string },
        data: { createdAt: day(0) },
      });
      await run(5);
      await run(30);
      await run(60);
      expect(steps()).toEqual(['d1']);
      await run(76);
      await run(82);
      expect(steps()).toEqual(['d1', 'd2']);
      await run(83); // a week after it
      expect(steps()).toEqual(['d1', 'd2', 'ask']);
    });

    it('nothing once a link has been marked sent', async () => {
      const as = await account();
      const { id, invitation } = await wedding(as);
      await publish(as, invitation, addDays(base, 150));
      const guest = await addGuest(as, id, invitation);
      await ctx.db.party.update({
        where: { id: guest.id as string },
        data: { createdAt: day(0) },
      });
      await ctx.db.partyInvitation.updateMany({
        where: { partyId: guest.id as string },
        data: { sentAt: day(1) },
      });
      await run(5);
      await run(30);
      expect(send).not.toHaveBeenCalled();
    });
  });

  describe('the rules', () => {
    it('one email a week per person across stages and weddings', async () => {
      const as = await account();
      const a = await wedding(as, [{ kind: 'traditional' }]);
      const b = await wedding(as, [{ kind: 'traditional' }]);
      await startedOn(a.id, 0);
      await startedOn(b.id, 0);
      await run(3);
      expect(send).toHaveBeenCalledTimes(1); // two weddings are due, one goes
      await run(4);
      expect(send).toHaveBeenCalledTimes(1);
      await run(10);
      expect(send).toHaveBeenCalledTimes(2); // the other one, a week later
    });

    it('draws the holdout at about 10 per stage, the same way every time', () => {
      const ids = Array.from({ length: 3000 }, () => randomUUID());
      for (const stage of NUDGE_STAGES) {
        const held = ids.filter((id) => inHoldout(id, stage));
        expect(held.length).toBeGreaterThan(220);
        expect(held.length).toBeLessThan(380);
        expect(ids.filter((id) => inHoldout(id, stage))).toEqual(held);
      }
    });

    it('the job does nothing until the admin switch is on, and stops when it goes off', async () => {
      expect(ctx.app.get(NudgesService)).toBeDefined();
      await account({ createdAt: day(0) });
      // Inline jobs run by name, as the job queue would. No switch row: off.
      await ctx.jobs.run('nudges:daily', { now: day(3).toISOString() });
      expect(steps()).toEqual([]);

      await ctx.db.nudgeSwitch.create({ data: { id: 1, on: true } });
      await ctx.jobs.run('nudges:daily', { now: day(3).toISOString() });
      expect(steps()).toEqual(['a1']);

      // Off again: the next step waits, and nothing is lost.
      await ctx.db.nudgeSwitch.update({
        where: { id: 1 },
        data: { on: false },
      });
      await ctx.jobs.run('nudges:daily', { now: day(10).toISOString() });
      expect(steps()).toEqual(['a1']);
    });
  });
});
