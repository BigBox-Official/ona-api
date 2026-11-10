import { EmailService } from '../src/shared/email/email.service';
import { PdfRenderer } from '../src/shared/pdf/pdf-renderer';
import { FileStorage } from '../src/shared/storage/file-storage';
import type { LocalFileStorage } from '../src/shared/storage/local-file-storage';
import type { StubPdfRenderer } from '../src/shared/pdf/stub-pdf.renderer';
import {
  clearDatabase,
  createTestApp,
  signInWithPhone,
  type SignedIn,
  type TestContext,
} from './support/test-app';

const OWNER_PHONE = '+2348012345678';
const PLANNER_PHONE = '+2348011112222';
const STRANGER_PHONE = '+2348087654321';
const BROWSER =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';

type Body = Record<string, any>;

describe('Guest book keepsake (e2e)', () => {
  let ctx: TestContext;
  let owner: SignedIn;
  let weddingId: string;
  let trad: string;
  let white: string;

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    owner = await signInWithPhone(ctx, OWNER_PHONE);
    const res = await ctx
      .http()
      .post('/api/v1/weddings')
      .set(owner.auth)
      .send({
        nameA: 'Tolu',
        nameB: 'Marco',
        timezone: 'Africa/Lagos',
        events: [
          { kind: 'traditional', date: '2027-06-11' },
          { kind: 'white', date: '2027-06-12' },
        ],
      })
      .expect(201);
    weddingId = res.body.data.id;
    [trad, white] = (res.body.data.invitations as Body[]).map(({ id }) => id);
    await publish(trad);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await ctx.app.close();
  });

  async function publish(invitationId: string) {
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
        where: { ...content.where, shown: true, venue: 'The Ọ̀rẹ́ Gardens' },
        day: {
          shown: true,
          items: [
            { time: '16:00', title: 'Ceremony' },
            { time: '15:30', title: 'Guests arrive' },
          ],
        },
        rsvp: { ...content.rsvp, replyBy: '2027-05-01', askSong: true },
      })
      .expect(200);
    await ctx
      .http()
      .post(`/api/v1/invitations/${invitationId}/publish`)
      .set(owner.auth)
      .expect(200);
  }

  /** A guest on the trad, replying through their personal link. */
  async function guestReplies(party: Body, reply: Body) {
    const res = await ctx
      .http()
      .post(`/api/v1/weddings/${weddingId}/parties`)
      .set(owner.auth)
      .send({ invitationIds: [trad], ...party })
      .expect(201);
    const token = res.body.data.invitations[0].token as string;
    await ctx
      .http()
      .post('/api/v1/public/rsvp')
      .set('user-agent', BROWSER)
      .send({ token, ...reply })
      .expect(200);
  }

  async function seedReplies() {
    await guestReplies(
      {
        name: 'Mr & Mrs Okafor',
        phone: '+2348031234567',
        email: 'amara@example.com',
        allowance: 1,
        members: [{ name: 'Amara Okafor' }, { name: 'Chidi Okafor' }],
      },
      {
        response: 'attending',
        members: [
          { name: 'Amara Okafor', diet: ['other'], dietNote: 'No sesame' },
          { name: 'Chidi Okafor', diet: ['vegetarian'] },
        ],
        song: { rawText: 'Ye — Burna Boy', title: 'Ye', artist: 'Burna Boy' },
        message: 'We’ve watched you two grow into each other.',
      },
    );
    await guestReplies(
      { name: 'Ngozi Eze', members: [{ name: 'Ngozi Eze' }] },
      {
        response: 'attending',
        members: [{ name: 'Ngozi Eze' }],
        song: { rawText: 'Ye — Burna Boy', title: 'Ye', artist: 'Burna Boy' },
      },
    );
    await guestReplies(
      { name: 'Uche Mohammed', members: [{ name: 'Uche Mohammed' }] },
      {
        response: 'declined',
        members: [{ name: 'Uche Mohammed' }],
        message: 'Sorry we’ll miss it! Sending love from Toronto.',
      },
    );
  }

  const request = (body: Body = {}, as = owner) =>
    ctx
      .http()
      .post(`/api/v1/weddings/${weddingId}/keepsakes`)
      .set(as.auth)
      .send({
        invitationIds: [trad, white],
        lookFromInvitationId: trad,
        include: { came: true, notes: true, songs: true, details: true },
        size: 'a4',
        ...body,
      });

  const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+/, '');
  const stub = () => ctx.app.get(PdfRenderer) as StubPdfRenderer;

  it('makes a PDF of names, notes and songs, and nothing private', async () => {
    await seedReplies();
    await ctx.db.user.update({
      where: { id: owner.userId },
      data: { email: 'tolu@example.com' },
    });
    const email = vi.spyOn(ctx.app.get(EmailService), 'send');

    const res = await request({ coverMessage: 'Thank you for dancing' }).expect(
      202,
    );
    const keepsake = res.body.data as Body;
    expect(keepsake).toMatchObject({
      status: 'ready',
      pages: expect.any(Number),
      bytes: expect.any(Number),
      downloadUrl: expect.stringContaining('/api/v1/files/keepsake-'),
    });
    // Cover, who came (two events), notes, songs, the day (two events), back.
    expect(keepsake.pages).toBe(8);
    expect(new Date(keepsake.expiresAt).getTime()).toBeGreaterThan(
      Date.now() + 23 * 3600_000,
    );

    const htmlIn = stub().lastHtml as string;
    for (const shown of [
      'Amara Okafor',
      'Chidi Okafor',
      'Ngozi Eze',
      'We’ve watched you two grow into each other.',
      'Sorry we’ll miss it! Sending love from Toronto.',
      '<cite>Uche</cite>',
      'Burna Boy',
      '×2',
      'Thank you for dancing',
      'The Ọ̀rẹ́ Gardens',
      'Guests arrive',
    ]) {
      expect(htmlIn).toContain(shown);
    }
    // A decline didn't come.
    expect(htmlIn).not.toContain('<span>Uche Mohammed</span>');
    for (const hidden of [
      '8031234567',
      'amara@example.com',
      'sesame',
      'vegetarian',
    ]) {
      expect(htmlIn).not.toContain(hidden);
    }

    const file = await ctx
      .http()
      .get(pathOf(keepsake.downloadUrl))
      .buffer(true)
      .expect(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.headers['cache-control']).toBe('private, no-store');
    expect(file.headers['content-disposition']).toContain(
      'tolu-marco-guest-book.pdf',
    );
    expect(file.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(file.body.length).toBe(keepsake.bytes);

    // The signature is the credential.
    await ctx
      .http()
      .get(
        pathOf(keepsake.downloadUrl).replace(/signature=[^&]+/, 'signature=x'),
      )
      .expect(404);
    await ctx
      .http()
      .get(
        pathOf(keepsake.downloadUrl).replace(
          /expires=\d+/,
          'expires=9999999999',
        ),
      )
      .expect(404);

    // The same link, once its time is up, even with the file still there.
    const link = new URL(keepsake.downloadUrl);
    const storage = ctx.app.get(FileStorage) as LocalFileStorage;
    const open = (now: Date) =>
      storage.open(
        link.pathname.split('/').at(-1) as string,
        link.searchParams.get('expires') as string,
        link.searchParams.get('filename') as string,
        link.searchParams.get('signature') as string,
        now,
      );
    expect(await open(new Date())).not.toBeNull();
    expect(await open(new Date(Date.now() + 25 * 3600_000))).toBeNull();

    expect(email).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'tolu@example.com',
        subject: 'Tolu & Marco · Your guest book keepsake',
        attachments: [
          expect.objectContaining({
            filename: 'tolu-marco-guest-book.pdf',
            contentType: 'application/pdf',
          }),
        ],
      }),
    );

    // Logged: who made it and what went in, never the names.
    const log = await ctx.db.auditLog.findFirstOrThrow({
      where: { action: 'keepsake' },
    });
    expect(log.actorUserId).toBe(owner.userId);
    expect(log.meta).toEqual({
      keepsakeId: keepsake.jobId,
      invitations: 2,
      include: { came: true, notes: true, songs: true, details: true },
      size: 'a4',
    });

    const polled = await ctx
      .http()
      .get(`/api/v1/weddings/${weddingId}/keepsakes/${keepsake.jobId}`)
      .set(owner.auth)
      .expect(200);
    expect(polled.body.data).toMatchObject({
      jobId: keepsake.jobId,
      status: 'ready',
    });
  });

  it('flows a long guest list onto more pages, and leaves out what was switched off', async () => {
    const members = Array.from({ length: 21 }, (_, i) => ({
      name: `Guest Number ${String(i + 1).padStart(2, '0')} Adeyemi-Okonkwo`,
    }));
    for (let i = 0; i < 6; i++) {
      await guestReplies(
        { name: `Family ${i}`, allowance: 20, members },
        { response: 'attending', members },
      );
    }
    const res = await request({
      invitationIds: [trad],
      include: { came: true, notes: false, songs: false, details: false },
    }).expect(202);
    // 126 long names: cover, several pages of names, back.
    expect(res.body.data.pages).toBeGreaterThanOrEqual(5);
    const htmlIn = stub().lastHtml as string;
    expect(htmlIn).toContain('(continued)');
    expect(htmlIn).not.toContain('The dance floor');
    expect(htmlIn).not.toContain('The day</span>');
  });

  it('is for the couple only', async () => {
    const planner = await signInWithPhone(ctx, PLANNER_PHONE);
    await ctx.db.weddingMember.create({
      data: {
        weddingId,
        userId: planner.userId,
        role: 'planner',
        joinedAt: new Date(),
      },
    });
    const refused = await request({}, planner).expect(403);
    expect(refused.body.message).toBe(
      'The guest book keepsake is for the couple to make.',
    );
    const stranger = await signInWithPhone(ctx, STRANGER_PHONE);
    await request({}, stranger).expect(404);

    const made = await request().expect(202);
    await ctx
      .http()
      .get(`/api/v1/weddings/${weddingId}/keepsakes/${made.body.data.jobId}`)
      .set(planner.auth)
      .expect(403);
  });

  it('checks the events, the cover message and the daily limit', async () => {
    const other = await ctx
      .http()
      .post('/api/v1/weddings')
      .set(owner.auth)
      .send({
        nameA: 'Ada',
        nameB: 'Obi',
        timezone: 'Africa/Lagos',
        events: [{ kind: 'civil', date: '2027-08-01' }],
      })
      .expect(201);
    const theirs = other.body.data.invitations[0].id as string;
    const wrong = await request({ invitationIds: [trad, theirs] }).expect(422);
    expect(wrong.body.field).toBe('invitationIds');
    await request({ lookFromInvitationId: theirs }).expect(422);
    await request({ coverMessage: 'x'.repeat(61) }).expect(422);
    await request({ invitationIds: [] }).expect(422);

    // Refused requests don't count; five made ones do.
    for (let i = 0; i < 5; i++) await request().expect(202);
    const limited = await request().expect(429);
    expect(limited.body).toMatchObject({
      code: 'TOO_MANY_REQUESTS',
      message: "You've made 5 keepsakes today. Try again tomorrow.",
    });
  });

  it('says it failed when the PDF can’t be made, and keeps no file', async () => {
    vi.spyOn(stub(), 'render').mockRejectedValueOnce(
      new Error('Chromium died'),
    );
    const res = await request().expect(202);
    expect(res.body.data).toMatchObject({
      status: 'failed',
      downloadUrl: null,
    });
    expect((await ctx.db.keepsake.findFirstOrThrow()).fileKey).toBeNull();
    // A failure on our side doesn't use up one of the day's five.
    for (let i = 0; i < 5; i++) await request().expect(202);
    await request().expect(429);
  });

  it('deletes the file when the download expires, and with the guests at the purge', async () => {
    await seedReplies();
    const first = (await request().expect(202)).body.data as Body;

    // A day later the link is dead and the file gone.
    await ctx.jobs.run('keepsake:expire', {
      now: new Date(Date.now() + 25 * 3600_000).toISOString(),
    });
    const expired = await ctx
      .http()
      .get(`/api/v1/weddings/${weddingId}/keepsakes/${first.jobId}`)
      .set(owner.auth)
      .expect(200);
    expect(expired.body.data).toMatchObject({
      status: 'expired',
      downloadUrl: null,
    });
    await ctx.http().get(pathOf(first.downloadUrl)).expect(404);

    // A past wedding can still make one: that's when it's made.
    await ctx.db.invitation.updateMany({
      where: { weddingId },
      data: { date: new Date('2026-06-12T00:00:00Z') },
    });
    await ctx
      .http()
      .patch(`/api/v1/weddings/${weddingId}`)
      .set(owner.auth)
      .send({ retention: 'three_months' })
      .expect(200);
    const second = (await request().expect(202)).body.data as Body;
    expect(second.status).toBe('ready');

    // The retention purge takes the keepsake with the guests.
    await ctx.jobs.run('maintenance:retention', {
      now: '2026-09-12T09:00:00Z',
    });
    expect(await ctx.db.party.count({ where: { weddingId } })).toBe(0);
    const purged = await ctx.db.keepsake.findUniqueOrThrow({
      where: { id: second.jobId },
    });
    expect(purged).toMatchObject({ status: 'expired', fileKey: null });
    await ctx.http().get(pathOf(second.downloadUrl)).expect(404);

    const gone = await request().expect(410);
    expect(gone.body.code).toBe('KEEPSAKE_UNAVAILABLE');
  });
});
