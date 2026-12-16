import { addDays } from '@ona-domain/wedding-dates';
import { todayIn } from '@ona-domain/guest-reply';
import type { NudgeStage, NudgeStep } from '@ona-domain/nudges';
import { CustomConfigService } from '../src/shared/config/config.service';
import { EmailService } from '../src/shared/email/email.service';
import {
  NudgeEmailsService,
  type NudgeToSend,
} from '../src/shared/email/services/nudge-emails.service';
import { verifyNudgeToken } from '../src/shared/email/utils/nudge-token';
import {
  clearDatabase,
  createTestApp,
  signInAs,
  type SignedIn,
  type TestContext,
} from './support/test-app';

type Body = Record<string, any>;
const ZONE = 'Africa/Lagos';
/** Handlebars writes = and & in attributes as entities; mail apps read them back. */
const decode = (html: string) =>
  html.replaceAll('&#x3D;', '=').replaceAll('&amp;', '&');

describe('Bring them back: the emails (e2e)', () => {
  let ctx: TestContext;
  let owner: SignedIn;
  let weddingId: string;
  let invitationId: string;
  let sent: Body[];
  const base = todayIn(ZONE);

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    owner = await signInAs(ctx, '+2348012345678');
    await ctx.db.user.update({
      where: { id: owner.userId },
      data: { name: 'Tolu Adeyemi', email: 'tolu@example.com' },
    });
    const res = await ctx
      .http()
      .post('/api/v1/weddings')
      .set(owner.auth)
      .send({
        nameA: 'Tolu',
        nameB: 'Marco',
        timezone: ZONE,
        events: [{ kind: 'white', date: addDays(base, 63) }],
      })
      .expect(201);
    weddingId = res.body.data.id;
    invitationId = (
      await ctx.db.invitation.findFirstOrThrow({ where: { weddingId } })
    ).id;
    sent = [];
    vi.spyOn(ctx.app.get(EmailService), 'send').mockImplementation((m) => {
      sent.push(m as unknown as Body);
      return Promise.resolve();
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await ctx.app.close();
  });

  const send = async (
    stage: NudgeStage,
    step: NudgeStep,
    extra: Partial<NudgeToSend> = {},
  ) => {
    await ctx.app.get(NudgeEmailsService).send({
      user: {
        id: owner.userId,
        name: 'Tolu Adeyemi',
        email: 'tolu@example.com',
      },
      stage,
      step,
      wedding:
        stage === 'a' ? null : { id: weddingId, nameA: 'Tolu', nameB: 'Marco' },
      usesApp: true,
      firstEventDate: addDays(base, 63),
      replyByDate: null,
      ...extra,
    });
    return sent.at(-1) as Body;
  };

  /** Every email: both parts, tracked links, the stop link, no leftovers. */
  function expectWellFormed(mail: Body, step: string) {
    expect(mail.to).toBe('tolu@example.com');
    expect(decode(mail.html)).toContain('/stop?t=');
    expect(mail.text).toContain('/stop?t=');
    expect(mail.html).not.toMatch(/\{\{|undefined|\[object/);
    expect(mail.text).not.toMatch(
      /\{\{|undefined|\[object|&amp;|&#x27;|<[a-z]/,
    );
    // The mail app's own Unsubscribe button posts to the API, one click.
    expect(mail.headers['List-Unsubscribe']).toMatch(
      /^<.+\/api\/v1\/public\/nudges\/stop\?t=[^>]+>$/,
    );
    expect(mail.headers['List-Unsubscribe-Post']).toBe(
      'List-Unsubscribe=One-Click',
    );
    if (step !== 'ask') {
      expect(decode(mail.html)).toContain(`from=nudge-${step}`);
      expect(mail.text).toContain(`from=nudge-${step}`);
      expect(mail.from).toBeUndefined();
      expect(mail.replyTo).toBeUndefined();
    }
  }

  it('A: day 3 and day 10', async () => {
    let mail = await send('a', 'a1');
    expectWellFormed(mail, 'a1');
    expect(mail.subject).toBe('Start with your names and a date');
    expect(mail.html).toContain('Hi Tolu');
    expect(mail.text).toContain('Hi Tolu,');
    mail = await send('a', 'a2');
    expectWellFormed(mail, 'a2');
    expect(mail.html).toContain('Your names');
  });

  it('B: shows how far it got and what is next', async () => {
    let mail = await send('b', 'b1');
    expectWellFormed(mail, 'b1');
    expect(mail.subject).toBe('Next up for your invitation: the venue');
    expect(mail.html).toContain('1 of 6 steps done');
    expect(mail.html).toContain('Tolu');
    expect(mail.html).toContain('White wedding');
    expect(mail.text).toContain('1 of 6 steps done. Next: the venue.');

    // A venue and a song move it along.
    const track = await ctx.db.musicTrack.create({
      data: {
        title: 'Song',
        version: 'Solo',
        durationSec: 100,
        sampleUrl: 'https://x/s',
        opusUrl: 'https://x/o',
        aacUrl: 'https://x/a',
        license: 'test',
      },
    });
    const draft = (
      await ctx.db.invitation.findUniqueOrThrow({
        where: { id: invitationId },
      })
    ).draft as Body;
    await ctx.db.invitation.update({
      where: { id: invitationId },
      data: {
        musicTrackId: track.id,
        draft: { ...draft, where: { ...draft.where, venue: 'The Gardens' } },
      },
    });
    mail = await send('b', 'b1');
    expect(mail.html).toContain('3 of 6 steps done');
    expect(mail.subject).toBe(
      'Next up for your invitation: the day’s timeline',
    );

    mail = await send('b', 'b30');
    expectWellFormed(mail, 'b30');
    expect(decode(mail.html)).toContain('builder/preview?from=nudge-b30');
  });

  it('B: day 60 invites the partner, or says you can do it together', async () => {
    let mail = await send('b', 'b60');
    expectWellFormed(mail, 'b60');
    expect(mail.html).toContain('Invite Marco as a co-host');
    expect(decode(mail.html)).toContain('role=cohost');
    expect(mail.text).toContain('Invite Marco as a co-host:');

    const cohost = await signInAs(ctx, '+2348099999999');
    await ctx.db.weddingMember.create({
      data: {
        weddingId,
        userId: cohost.userId,
        role: 'cohost',
        displayName: 'Marco',
        joinedAt: new Date(),
        inviteTokenHash: 'hash',
      },
    });
    mail = await send('b', 'b60');
    expect(mail.html).toContain('Finish it together with Marco');
    expect(decode(mail.html)).not.toContain('role=cohost');
  });

  it('B: 12 weeks, with what is left to do', async () => {
    const mail = await send('b', 'b2');
    expectWellFormed(mail, 'b2');
    expect(mail.subject).toBe('9 weeks to your White wedding');
    expect(mail.html).toContain('9 weeks to go');
    expect(mail.html).toContain('Add the venue');
    expect(mail.html).toContain('63');
    expect(mail.text).toContain('63 days to the wedding');
  });

  it('C: the first email follows the device', async () => {
    let mail = await send('c', 'c1', { usesApp: true });
    expectWellFormed(mail, 'c1');
    expect(mail.html.indexOf('From your contacts')).toBeLessThan(
      mail.html.indexOf('Paste a list'),
    );
    expect(mail.text).toMatch(/1\. From your contacts/);
    mail = await send('c', 'c1', { usesApp: false });
    expect(mail.html.indexOf('Paste a list')).toBeLessThan(
      mail.html.indexOf('From your contacts, in the app'),
    );
    expect(mail.text).toMatch(/1\. Paste a list/);
    mail = await send('c', 'c2');
    expectWellFormed(mail, 'c2');
    expect(mail.html).toContain('Let family add their own guests');
  });

  it('D: the guests on the list, then the reply-by date', async () => {
    for (const name of ['Okafor', 'Bello']) {
      await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/parties`)
        .set(owner.auth)
        .send({ name, invitationIds: [invitationId] })
        .expect(201);
    }
    let mail = await send('d', 'd1', { replyByDate: addDays(base, 40) });
    expectWellFormed(mail, 'd1');
    expect(mail.subject).toBe('2 guests on your list, none sent yet');
    expect(mail.html).toContain('days to reply-by');
    mail = await send('d', 'd2', { replyByDate: '2027-05-01' });
    expectWellFormed(mail, 'd2');
    expect(mail.subject).toBe(
      'Replies are due on 1 May. Nobody has their link yet.',
    );
    expect(mail.html).toContain('none of your 2 guests has their link yet');
    expect(decode(mail.html)).toContain('builder/rsvp?from=nudge-d2');
  });

  it('the last email: from Daniel, with four signed answers', async () => {
    for (const stage of ['a', 'b', 'c', 'd'] as const) {
      const mail = await send(stage, 'ask');
      expect(mail.subject).toBe('Can I ask you something?');
      expect(mail.from).toMatch(/onarsvp\.com|ona/i);
      expect(mail.replyTo).toBeTruthy();
      expect(decode(mail.html)).toContain('/stop?t=');
      const urls = [
        ...(mail.text as string).matchAll(/\/why\?t=([^&\s]+)&a=(\w+)/g),
      ];
      expect(urls.map((m) => m[2])).toEqual([
        'later',
        'other',
        'confusing',
        'changed',
      ]);
      const secret = ctx.app.get(CustomConfigService).env.auth.jwtAccessSecret;
      expect(verifyNudgeToken(secret, urls[0][1], 'answer')).toMatchObject({
        u: owner.userId,
        s: stage,
        w: stage === 'a' ? null : weddingId,
      });
      expect(verifyNudgeToken(secret, `${urls[0][1]}x`, 'answer')).toBeNull();
      expect(
        verifyNudgeToken('another secret', urls[0][1], 'answer'),
      ).toBeNull();
    }
  });
});
