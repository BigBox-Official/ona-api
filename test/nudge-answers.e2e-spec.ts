import { randomUUID } from 'node:crypto';
import { NUDGE_STAGES } from '@ona-domain/nudges';
import { CustomConfigService } from '../src/shared/config/config.service';
import { signNudgeToken } from '../src/shared/email/utils/nudge-token';
import {
  clearDatabase,
  createTestApp,
  signInAs,
  type SignedIn,
  type TestContext,
} from './support/test-app';

describe('Bring them back: answers and stopping (e2e)', () => {
  let ctx: TestContext;
  let owner: SignedIn;
  let weddingId: string;
  let secret: string;

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    secret = ctx.app.get(CustomConfigService).env.auth.jwtAccessSecret;
    owner = await signInAs(ctx, '+2348012345678');
    const res = await ctx
      .http()
      .post('/api/v1/weddings')
      .set(owner.auth)
      .send({
        nameA: 'Tolu',
        nameB: 'Marco',
        timezone: 'Africa/Lagos',
        events: [{ kind: 'white' }],
      })
      .expect(201);
    weddingId = res.body.data.id;
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  const token = (
    purpose: 'answer' | 'stop',
    over: Record<string, unknown> = {},
  ) =>
    signNudgeToken(secret, {
      p: purpose,
      u: owner.userId,
      w: weddingId,
      s: 'b',
      exp: Math.floor(Date.now() / 1000) + 3600,
      ...over,
    } as never);

  const askSent = (over: Record<string, unknown> = {}) =>
    ctx.db.nudgeLog.create({
      data: {
        userId: owner.userId,
        weddingId,
        stage: 'b',
        step: 'ask',
        closedAt: new Date(),
        ...over,
      },
    });

  const answer = (body: Record<string, unknown>) =>
    ctx.http().post('/api/v1/public/nudges/answer').send(body);

  it('records an answer without signing in, and closes the stage', async () => {
    await askSent();
    await answer({ token: token('answer'), answer: 'other' }).expect(204);
    const row = await ctx.db.nudgeLog.findFirstOrThrow({
      where: { step: 'ask' },
    });
    expect(row).toMatchObject({ answer: 'other', detail: null });
    expect(row.answeredAt).not.toBeNull();
    expect(row.closedAt).not.toBeNull();
  });

  it('keeps the first answer, and lets "confusing" gain its detail once', async () => {
    await askSent();
    await answer({ token: token('answer'), answer: 'confusing' }).expect(204);
    await answer({
      token: token('answer'),
      answer: 'confusing',
      detail: '  The date step  ',
    }).expect(204);
    await answer({
      token: token('answer'),
      answer: 'confusing',
      detail: 'Something else',
    }).expect(204);
    await answer({ token: token('answer'), answer: 'changed' }).expect(204);
    const row = await ctx.db.nudgeLog.findFirstOrThrow({
      where: { step: 'ask' },
    });
    expect(row.answer).toBe('confusing');
    expect(row.detail).toBe('The date step');
    // The later "changed" did nothing: no other stage was closed.
    expect(await ctx.db.nudgeLog.count({ where: { step: 'closed' } })).toBe(0);
  });

  it('keeps a detail only for "confusing"', async () => {
    await askSent();
    await answer({
      token: token('answer'),
      answer: 'later',
      detail: 'x',
    }).expect(204);
    expect(
      (await ctx.db.nudgeLog.findFirstOrThrow({ where: { step: 'ask' } }))
        .detail,
    ).toBeNull();
    await answer({
      token: token('answer'),
      answer: 'confusing',
      detail: 'x'.repeat(501),
    }).expect(422);
  });

  it('"later" reopens the stage for one more email', async () => {
    await askSent();
    await answer({ token: token('answer'), answer: 'later' }).expect(204);
    const row = await ctx.db.nudgeLog.findFirstOrThrow({
      where: { step: 'ask' },
    });
    expect(row.answer).toBe('later');
    expect(row.closedAt).toBeNull();
    // After the second ask the stage stays closed, whatever they tap.
    const second = await askSent({ step: 'ask2' });
    await answer({ token: token('answer'), answer: 'later' }).expect(204);
    const after = await ctx.db.nudgeLog.findUniqueOrThrow({
      where: { id: second.id },
    });
    expect(after.closedAt).not.toBeNull();
  });

  it('"changed" closes every stage of that wedding, quietly, and nothing else', async () => {
    await askSent();
    const other = await ctx
      .http()
      .post('/api/v1/weddings')
      .set(owner.auth)
      .send({
        nameA: 'Ada',
        nameB: 'Femi',
        timezone: 'Africa/Lagos',
        events: [{ kind: 'white' }],
      })
      .expect(201);
    await answer({ token: token('answer'), answer: 'changed' }).expect(204);
    const closed = await ctx.db.nudgeLog.findMany({
      where: { step: 'closed' },
    });
    expect(closed.map((r) => r.stage).sort()).toEqual([...NUDGE_STAGES].sort());
    expect(closed.every((r) => r.weddingId === weddingId && r.skipped)).toBe(
      true,
    );
    expect(closed.some((r) => r.weddingId === other.body.data.id)).toBe(false);
  });

  it('refuses a token that is forged, expired, for another purpose or matches no email', async () => {
    await askSent();
    const refuse = (t: string) =>
      answer({ token: t, answer: 'other' }).expect(404);
    await refuse(`${token('answer')}x`);
    await refuse(token('answer', { exp: Math.floor(Date.now() / 1000) - 10 }));
    await refuse(token('stop'));
    await refuse(token('answer', { u: randomUUID() }));
    await refuse(token('answer', { s: 'c' }));
    // Signed, but the ids aren't ids (the email preview makes these): a 404, never a database error.
    await refuse(token('answer', { u: 'u1' }));
    await refuse(token('answer', { w: 'w1' }));
    await refuse('not a token');
    await answer({ token: token('answer'), answer: 'whatever' }).expect(422);
    expect(
      (await ctx.db.nudgeLog.findFirstOrThrow({ where: { step: 'ask' } }))
        .answer,
    ).toBeNull();
  });

  it('never answers for an email that was held out or skipped', async () => {
    await askSent({ holdout: true });
    await answer({ token: token('answer'), answer: 'other' }).expect(404);
  });

  describe('stop', () => {
    it('turns the reminders off, from the web page or the mail app, and repeats safely', async () => {
      await ctx
        .http()
        .post('/api/v1/public/nudges/stop')
        .send({ token: token('stop') })
        .expect(204);
      expect(
        (await ctx.db.user.findUniqueOrThrow({ where: { id: owner.userId } }))
          .nudgesOff,
      ).toBe(true);

      await ctx.db.user.update({
        where: { id: owner.userId },
        data: { nudgesOff: false },
      });
      // The mail app's button: a form body, the token in the query.
      await ctx
        .http()
        .post(`/api/v1/public/nudges/stop?t=${token('stop')}`)
        .type('form')
        .send('List-Unsubscribe=One-Click')
        .expect(204);
      await ctx
        .http()
        .post(`/api/v1/public/nudges/stop?t=${token('stop')}`)
        .expect(204);
      expect(
        (await ctx.db.user.findUniqueOrThrow({ where: { id: owner.userId } }))
          .nudgesOff,
      ).toBe(true);
    });

    it('refuses a bad token, and an answer link cannot stop anything', async () => {
      const stop = (t?: string) =>
        ctx.http().post(`/api/v1/public/nudges/stop${t ? `?t=${t}` : ''}`);
      await stop().expect(404);
      await stop('nope').expect(404);
      await stop(token('answer')).expect(404);
      await stop(token('stop', { exp: 1 })).expect(404);
      await stop(token('stop', { u: 'u1' })).expect(404);
      expect(
        (await ctx.db.user.findUniqueOrThrow({ where: { id: owner.userId } }))
          .nudgesOff,
      ).toBe(false);
    });

    it('is a setting on the account too: "Tips and reminders"', async () => {
      const me = await ctx.http().get('/api/v1/me').set(owner.auth).expect(200);
      expect(me.body.data.nudgesOff).toBe(false);
      const res = await ctx
        .http()
        .patch('/api/v1/me')
        .set(owner.auth)
        .send({ nudgesOff: true })
        .expect(200);
      expect(res.body.data.nudgesOff).toBe(true);
      await ctx
        .http()
        .patch('/api/v1/me')
        .set(owner.auth)
        .send({ nudgesOff: 'yes' })
        .expect(422);
    });
  });
});
