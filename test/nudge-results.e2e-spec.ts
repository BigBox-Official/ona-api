import {
  clearDatabase,
  createTestApp,
  signInAs,
  signInAsAdmin,
  type SignedIn,
  type TestContext,
} from './support/test-app';

describe('Bring them back: did it work (e2e)', () => {
  let ctx: TestContext;
  let owner: SignedIn;
  let weddingId: string;

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    owner = await signInAs(ctx, '+2348012345678');
    const res = await ctx
      .http()
      .post('/api/v1/weddings')
      .set(owner.auth)
      .send({
        nameA: 'Tolu',
        nameB: 'Marco',
        timezone: 'Africa/Lagos',
        events: [{ kind: 'white', date: '2027-06-11' }],
      })
      .expect(201);
    weddingId = res.body.data.id;
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  const log = (over: Record<string, unknown> = {}) =>
    ctx.db.nudgeLog.create({
      data: {
        userId: owner.userId,
        weddingId,
        stage: 'b',
        step: 'b1',
        ...over,
      },
    });
  const cameBack = (from: string) =>
    ctx.http().post('/api/v1/me/came-back').set(owner.auth).send({ from });

  describe('POST /me/came-back', () => {
    it('stamps the newest matching email once', async () => {
      const older = await log({
        sentAt: new Date(Date.now() - 3 * 86_400_000),
      });
      const newer = await log({ stage: 'c', step: 'b1' });
      await cameBack('nudge-b1').expect(204);
      await cameBack('nudge-b1').expect(204);
      const rows = await ctx.db.nudgeLog.findMany({
        orderBy: { sentAt: 'asc' },
      });
      const [a, b] = [older.id, newer.id].map((id) =>
        rows.find((r) => r.id === id)!,
      );
      expect(b.cameBackAt).not.toBeNull();
      // The second visit went to the other, older email, not the same one twice.
      expect(a.cameBackAt).not.toBeNull();
      await cameBack('nudge-b1').expect(204);
      expect(
        (await ctx.db.nudgeLog.findMany()).filter((r) => r.cameBackAt).length,
      ).toBe(2);
    });

    it('says nothing about what it ignored', async () => {
      await log({ holdout: true });
      await log({ step: 'b30', skipped: true });
      await log({
        step: 'b60',
        sentAt: new Date(Date.now() - 40 * 86_400_000),
      });
      for (const from of [
        'nudge-b1',
        'nudge-b30',
        'nudge-b60',
        'nudge-zz',
        'nudge-closed',
        'home',
        '',
      ]) {
        await cameBack(from).expect(204);
      }
      expect(
        await ctx.db.nudgeLog.count({ where: { cameBackAt: { not: null } } }),
      ).toBe(0);
    });

    it("never marks someone else's email, and needs a sign-in", async () => {
      const other = await signInAs(ctx, '+2348099999999');
      await log();
      await ctx
        .http()
        .post('/api/v1/me/came-back')
        .set(other.auth)
        .send({ from: 'nudge-b1' })
        .expect(204);
      expect(
        await ctx.db.nudgeLog.count({ where: { cameBackAt: { not: null } } }),
      ).toBe(0);
      await ctx
        .http()
        .post('/api/v1/me/came-back')
        .send({ from: 'nudge-b1' })
        .expect(401);
      await cameBack('x'.repeat(61)).expect(422);
    });
  });

  describe('GET /admin/nudges/comments', () => {
    const comment = (detail: string | null, minutesAgo: number, over = {}) =>
      ctx.db.nudgeLog.create({
        data: {
          userId: owner.userId,
          weddingId,
          stage: 'b',
          step: 'ask',
          answer: 'confusing',
          detail,
          answeredAt: new Date(Date.now() - minutesAgo * 60_000),
          ...over,
        },
      });

    it('lists only comments, newest first, with nothing that says who', async () => {
      const admin = await signInAsAdmin(ctx, '+2348000000099');
      await comment('Where is the second event? <b>x</b>', 5);
      await comment('Too many steps', 1, { stage: 'c' });
      await comment(null, 2, { stage: 'd' });
      await comment('Old one', 60 * 24 * 100, { stage: 'a' });
      const get = (q = '') =>
        ctx.http().get(`/api/v1/admin/nudges/comments${q}`).set(admin.auth);

      const res = await get().expect(200);
      expect(res.body.data.map((c: { detail: string }) => c.detail)).toEqual([
        'Too many steps',
        'Where is the second event? <b>x</b>',
      ]);
      expect(Object.keys(res.body.data[0]).sort()).toEqual([
        'answeredAt',
        'detail',
        'id',
        'stage',
      ]);
      expect(res.body.pagination.total).toBe(2);
      expect(JSON.stringify(res.body)).not.toContain(owner.userId);
      expect(JSON.stringify(res.body)).not.toContain(weddingId);

      const onlyB = await get('?stage=b').expect(200);
      expect(onlyB.body.data).toHaveLength(1);
      const wide = await get('?lastDays=365').expect(200);
      expect(wide.body.data).toHaveLength(3);
      const paged = await get('?limit=1&page=2').expect(200);
      expect(paged.body.data.map((c: { detail: string }) => c.detail)).toEqual([
        'Where is the second event? <b>x</b>',
      ]);
      await get('?stage=z').expect(422);
      await get('?lastDays=0').expect(422);
    });

    it('is for admins only', async () => {
      await ctx
        .http()
        .get('/api/v1/admin/nudges/comments')
        .set(owner.auth)
        .expect(403);
    });
  });

  describe('the admin switch', () => {
    it('starts off, is turned on and off by an admin, and is audited', async () => {
      const admin = await signInAsAdmin(ctx, '+2348000000099');
      const put = (on: unknown) =>
        ctx
          .http()
          .put('/api/v1/admin/nudges/switch')
          .set(admin.auth)
          .send({ on });
      const first = await ctx
        .http()
        .get('/api/v1/admin/nudges/switch')
        .set(admin.auth)
        .expect(200);
      expect(first.body.data).toMatchObject({
        on: false,
        running: false,
        changedBy: null,
      });

      const on = await put(true).expect(200);
      expect(on.body.data).toMatchObject({
        on: true,
        changedById: admin.userId,
      });
      // The test server doesn't allow the job (NUDGES_ENABLED is off): not running.
      expect(on.body.data.allowedByServer).toBe(false);
      expect(on.body.data.running).toBe(false);
      expect(
        (await ctx.db.nudgeSwitch.findUniqueOrThrow({ where: { id: 1 } })).on,
      ).toBe(true);

      await put(false).expect(200);
      const audits = await ctx.db.auditLog.findMany({
        orderBy: { at: 'asc' },
      });
      expect(
        audits.map((a) => (a.meta as { operation?: string }).operation),
      ).toEqual(['nudges.on', 'nudges.off']);
      await put('yes').expect(422);
    });

    it('is for admins only, and the funnel follows it', async () => {
      await ctx
        .http()
        .get('/api/v1/admin/nudges/switch')
        .set(owner.auth)
        .expect(403);
      await ctx
        .http()
        .put('/api/v1/admin/nudges/switch')
        .set(owner.auth)
        .send({ on: true })
        .expect(403);
    });
  });

  describe('GET /admin/nudges/funnel', () => {
    it('counts each stage, with the holdout beside it', async () => {
      const admin = await signInAsAdmin(ctx, '+2348000000099');
      const helper = await signInAs(ctx, '+2348077777777');
      // Stage B: two emailed (one came back in 2 days, one after 10), one held out.
      await log({ cameBackAt: new Date(Date.now() + 2 * 86_400_000) });
      await ctx.db.nudgeLog.create({
        data: {
          userId: helper.userId,
          weddingId,
          stage: 'b',
          step: 'b1',
          cameBackAt: new Date(Date.now() + 10 * 86_400_000),
          answer: 'later',
        },
      });
      await ctx.db.nudgeLog.create({
        data: {
          userId: admin.userId,
          weddingId,
          stage: 'b',
          step: 'b1',
          holdout: true,
        },
      });
      // Skipped rows and "closed" markers are not emails.
      await log({ step: 'b30', skipped: true });
      await log({ step: 'closed' });
      await ctx.db.user.update({
        where: { id: helper.userId },
        data: { nudgesOff: true },
      });

      const res = await ctx
        .http()
        .get('/api/v1/admin/nudges/funnel')
        .set(admin.auth)
        .expect(200);
      expect(res.body.data.lastDays).toBe(90);
      // The test environment has the job off.
      expect(res.body.data.enabled).toBe(false);
      const stages = Object.fromEntries(
        res.body.data.stages.map((s: { stage: string }) => [s.stage, s]),
      );
      expect(Object.keys(stages)).toEqual(['a', 'b', 'c', 'd']);
      expect(stages.b.sent).toMatchObject({
        people: 2,
        emails: 2,
        cameBackWithin7Days: 1,
        stopped: 1,
        movedOn: 0,
      });
      expect(stages.b.holdout).toEqual({ people: 1, movedOn: 0 });
      expect(stages.b.answers).toEqual([{ answer: 'later', count: 1 }]);
      expect(stages.c.sent).toMatchObject({ people: 0, emails: 0 });

      // The wedding goes live: both of its people have moved on.
      await ctx.db.invitation.updateMany({
        where: { weddingId },
        data: { state: 'live' },
      });
      const after = await ctx
        .http()
        .get('/api/v1/admin/nudges/funnel?lastDays=30')
        .set(admin.auth)
        .expect(200);
      const b = after.body.data.stages.find(
        (s: { stage: string }) => s.stage === 'b',
      );
      expect(b.sent.movedOn).toBe(2);
      expect(b.holdout.movedOn).toBe(1);
    });

    it('is for admins only, and checks the window', async () => {
      await ctx
        .http()
        .get('/api/v1/admin/nudges/funnel')
        .set(owner.auth)
        .expect(403);
      const admin = await signInAsAdmin(ctx, '+2348000000099');
      await ctx
        .http()
        .get('/api/v1/admin/nudges/funnel?lastDays=0')
        .set(admin.auth)
        .expect(422);
      await ctx
        .http()
        .get('/api/v1/admin/nudges/funnel?lastDays=400')
        .set(admin.auth)
        .expect(422);
    });
  });
});
