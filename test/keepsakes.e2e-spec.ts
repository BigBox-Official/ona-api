import sharp from 'sharp';
import { UsersService } from '../src/domains/global/users/users.service';
import { EmailService } from '../src/shared/email/email.service';
import { PdfRenderer } from '../src/shared/pdf/pdf-renderer';
import { FileStorage } from '../src/shared/storage/file-storage';
import type { LocalFileStorage } from '../src/shared/storage/local-file-storage';
import type { StubPdfRenderer } from '../src/shared/pdf/stub-pdf.renderer';
import {
  clearDatabase,
  createTestApp,
  signInAsAdmin,
  signInWithPhone,
  type SignedIn,
  type TestContext,
} from './support/test-app';

const OWNER_PHONE = '+2348012345678';
const PLANNER_PHONE = '+2348011112222';
const STRANGER_PHONE = '+2348087654321';
const ADMIN_PHONE = '+2348055500001';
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
            { time: '16:00', title: 'Ceremony', note: 'In the main hall' },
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
      design: 'classic',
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

  it('signs notes with first names, or full names when asked', async () => {
    await seedReplies();
    await request({}).expect(202);
    expect(stub().lastHtml).toContain('<cite>Uche</cite>');
    expect(stub().lastHtml).not.toContain('<cite>Uche Mohammed</cite>');

    await request({ noteNames: 'full' }).expect(202);
    expect(stub().lastHtml).toContain('<cite>Uche Mohammed</cite>');
    expect(stub().lastHtml).toContain('<cite>Amara Okafor</cite>');

    const bad = await request({ noteNames: 'nickname' }).expect(422);
    expect(bad.body.message).toContain('first names or full names');
  });

  describe('a note as a picture to share', () => {
    const partyId = async (search: string) =>
      (
        await ctx
          .http()
          .get(`/api/v1/weddings/${weddingId}/parties`)
          .query({ search })
          .set(owner.auth)
          .expect(200)
      ).body.data[0].id as string;
    const card = (
      party: string,
      body: Body = {},
      invitation = trad,
      as = owner,
    ) =>
      ctx
        .http()
        .post(`/api/v1/parties/${party}/invitations/${invitation}/note-image`)
        .set(as.auth)
        .send(body);

    it('takes a style: paper, accent or deep, and refuses anything else', async () => {
      await seedReplies();
      const amara = await partyId('Amara');
      await card(amara, { style: 'accent' }).expect(200);
      expect(stub().lastHtml).toContain('class="card accent"');
      await card(amara, { style: 'paper' }).expect(200);
      expect(stub().lastHtml).toContain('class="card paper"');
      await card(amara, { style: 'deep' }).expect(200);
      expect(stub().lastHtml).toContain('class="card deep"');
      await card(amara, { style: 'neon' }).expect(422);
    });

    it('is free, comes back as base64 and is signed with the first name unless asked', async () => {
      await seedReplies();
      const amara = await partyId('Amara');
      const res = await card(amara).expect(200);
      expect(res.body.data).toMatchObject({
        contentType: 'image/png',
        width: 1080,
        height: 1920,
        base64: expect.any(String),
      });
      expect(
        Buffer.from(res.body.data.base64, 'base64').subarray(1, 4).toString(),
      ).toBe('PNG');
      const html = stub().lastHtml as string;
      expect(html).toContain('We’ve watched you two grow into each other.');
      expect(html).toContain('<cite>Amara</cite>');
      expect(html).toMatch(/Made with\s*<span[^>]*>Ọ̀nà<\/span\s*>/);
      // The note and a name, never contact details or diets.
      for (const hidden of ['8031234567', 'amara@example.com', 'sesame']) {
        expect(html).not.toContain(hidden);
      }

      await card(amara, { noteNames: 'full' }).expect(200);
      expect(stub().lastHtml).toContain('<cite>Amara Okafor</cite>');
      await card(amara, { noteNames: 'nickname' }).expect(422);
    });

    it('works for a guest who declined, and says there is no note when there is none', async () => {
      await seedReplies();
      await card(await partyId('Uche')).expect(200);
      // Replied with no message, and an event they weren't asked to.
      await card(await partyId('Ngozi')).expect(404);
      const amara = await partyId('Amara');
      const other = await card(amara, {}, white).expect(404);
      expect(other.body.code).toBe('NOTE_NOT_FOUND');
    });

    it('is for the wedding’s own people, and says so plainly when it fails', async () => {
      await seedReplies();
      const amara = await partyId('Amara');
      const stranger = await signInWithPhone(ctx, '+2348099900001');
      await card(amara, {}, trad, stranger).expect(404);
      await ctx
        .http()
        .post(`/api/v1/parties/${amara}/invitations/${trad}/note-image`)
        .expect(401);

      vi.spyOn(stub(), 'renderImage').mockRejectedValueOnce(new Error('down'));
      const down = await card(amara).expect(503);
      expect(down.body.code).toBe('NOTE_IMAGE_UNAVAILABLE');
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

  it('shares a keepsake through an opaque link that resolves to a fresh download', async () => {
    await seedReplies();
    const made = (await request().expect(202)).body.data as Body;
    expect(made.shareUrl).toMatch(/^http:\/\/localhost:4200\/d\/[\w-]{24}$/);
    const code = (made.shareUrl as string).split('/').at(-1) as string;

    // The same link on every read.
    const read = await ctx
      .http()
      .get(`/api/v1/weddings/${weddingId}/keepsakes/${made.jobId}`)
      .set(owner.auth)
      .expect(200);
    expect(read.body.data.shareUrl).toBe(made.shareUrl);

    const opened = await ctx
      .http()
      .get(`/api/v1/public/keepsake-downloads/${code}`)
      .expect(200);
    expect(opened.headers['cache-control']).toBe('no-store');
    expect(Object.keys(opened.body.data).sort()).toEqual([
      'expiresAt',
      'filename',
      'url',
    ]);
    expect(opened.body.data.filename).toBe('tolu-marco-guest-book.pdf');
    const link = new URL(opened.body.data.url);
    expect(Number(link.searchParams.get('expires')) * 1000).toBeLessThan(
      Date.now() + 11 * 60_000,
    );
    const file = await ctx
      .http()
      .get(pathOf(opened.body.data.url))
      .buffer(true)
      .expect(200);
    expect(file.body.subarray(0, 5).toString()).toBe('%PDF-');

    // Unknown and malformed codes are the same 404.
    for (const bad of ['x'.repeat(24), 'short', 'a'.repeat(80)]) {
      const res = await ctx
        .http()
        .get(`/api/v1/public/keepsake-downloads/${bad}`)
        .expect(404);
      expect(res.body.code).toBe('NOT_FOUND');
    }

    // Past its window, even before the hourly job deletes the file.
    await ctx.db.keepsake.update({
      where: { id: made.jobId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const gone = await ctx
      .http()
      .get(`/api/v1/public/keepsake-downloads/${code}`)
      .expect(410);
    expect(gone.body).toMatchObject({
      code: 'KEEPSAKE_EXPIRED',
      message: 'This copy has expired. Ask the couple to make it again.',
    });
    // And once the file is deleted.
    await ctx.jobs.run('keepsake:expire', {});
    await ctx
      .http()
      .get(`/api/v1/public/keepsake-downloads/${code}`)
      .expect(410);
    const after = await ctx
      .http()
      .get(`/api/v1/weddings/${weddingId}/keepsakes/${made.jobId}`)
      .set(owner.auth)
      .expect(200);
    expect(after.body.data.shareUrl).toBeNull();
  });

  it('has no share link while a keepsake is not ready', async () => {
    vi.spyOn(stub(), 'render').mockRejectedValueOnce(
      new Error('Chromium died'),
    );
    const res = await request().expect(202);
    expect(res.body.data).toMatchObject({ status: 'failed', shareUrl: null });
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

  describe('designs and the paywall', () => {
    const entitlement = (as = owner) =>
      ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}/keepsakes/entitlement`)
        .set(as.auth);

    const price = (design: string, currency: string, amount: number) =>
      ctx.db.keepsakePrice.upsert({
        where: { design_currency: { design: design as any, currency } },
        create: { design: design as any, currency, amount },
        update: { amount },
      });

    // Prices are data, so each test sets the ones it needs.
    beforeEach(async () => {
      await ctx.db.keepsakePrice.deleteMany();
      await price('classic', 'NGN', 0);
      await price('heirloom', 'NGN', 600000);
      await price('signature', 'NGN', 1200000);
      await price('heirloom', 'USD', 1000);
      await price('signature', 'USD', 2000);
    });

    const designs = async (as = owner) => {
      const { currency, designs } = (await entitlement(as).expect(200)).body
        .data as Body;
      return {
        currency: currency as string,
        by: Object.fromEntries(
          (designs as Body[]).map((d) => [d.design, d]),
        ) as Record<string, Body>,
      };
    };

    const adminGrant = async (design: string) => {
      const admin = await signInAsAdmin(ctx, ADMIN_PHONE);
      const res = await ctx
        .http()
        .post(`/api/v1/admin/weddings/${weddingId}/keepsake-purchases`)
        .set(admin.auth)
        .send({ design })
        .expect(201);
      return { admin, purchase: res.body.data as Body };
    };

    it('makes Classic by default, free', async () => {
      const made = (await request().expect(202)).body.data as Body;
      expect(made.design).toBe('classic');
      const asked = (await request({ design: 'classic' }).expect(202)).body
        .data as Body;
      expect(asked.design).toBe('classic');
      await request({ design: 'gold' }).expect(422);
    });

    it('locks a design until the wedding has it, and a refusal costs nothing', async () => {
      const locked = await request({ design: 'signature' }).expect(402);
      expect(locked.body).toMatchObject({
        code: 'KEEPSAKE_LOCKED',
        message: 'Unlock Signature to make this design.',
        field: 'design',
      });
      expect(await ctx.db.keepsake.count({ where: { weddingId } })).toBe(0);
      // Refused requests don't count towards the 5 a day.
      for (let i = 0; i < 5; i++) {
        await request({ design: 'heirloom' }).expect(402);
      }
      await request().expect(202);
    });

    it('says what each design costs and whether it is unlocked', async () => {
      const { currency, by } = await designs();
      expect(currency).toBe('NGN');
      expect(by).toMatchObject({
        classic: { unlocked: true, price: 0 },
        heirloom: { unlocked: false, price: 600000 },
        signature: { unlocked: false, price: 1200000 },
      });
    });

    it('unlocks each design on its own: buying one never unlocks another', async () => {
      const { admin, purchase } = await adminGrant('signature');
      const { by } = await designs();
      expect(by.signature.unlocked).toBe(true);
      expect(by.heirloom.unlocked).toBe(false);
      // The price of the one still locked is its own, not a difference.
      expect(by.heirloom.price).toBe(600000);

      // Signature is made; Heirloom is still locked.
      expect(
        (await request({ design: 'signature' }).expect(202)).body.data.design,
      ).toBe('signature');
      await request({ design: 'heirloom' }).expect(402);

      // A co-host sees the same: it is the wedding's.
      const cohost = await signInWithPhone(ctx, STRANGER_PHONE);
      await ctx.db.weddingMember.create({
        data: {
          weddingId,
          userId: cohost.userId,
          role: 'cohost',
          joinedAt: new Date(),
        },
      });
      expect((await designs(cohost)).by.signature.unlocked).toBe(true);

      await ctx
        .http()
        .post(
          `/api/v1/admin/weddings/${weddingId}/keepsake-purchases/${purchase.id}/refund`,
        )
        .set(admin.auth)
        .expect(200);
      expect((await designs()).by.signature.unlocked).toBe(false);
      await request({ design: 'signature' }).expect(402);
    });

    it('treats a price of zero as free, and a missing price as not for sale', async () => {
      await price('heirloom', 'NGN', 0);
      expect((await designs()).by.heirloom).toMatchObject({
        unlocked: true,
        price: 0,
      });
      // Free means unlocked: it gets past the paywall.
      const made = (await request({ design: 'heirloom' }).expect(202)).body
        .data as Body;
      expect(made.design).toBe('heirloom');

      await ctx.db.keepsakePrice.deleteMany({
        where: { design: 'signature' },
      });
      expect((await designs()).by.signature).toMatchObject({
        unlocked: false,
        price: null,
      });
      await request({ design: 'signature' }).expect(402);
    });

    it('can price Classic too, and a grant then unlocks it', async () => {
      await price('classic', 'NGN', 200000);
      expect((await designs()).by.classic).toMatchObject({
        unlocked: false,
        price: 200000,
      });
      await request().expect(402);
      await adminGrant('classic');
      await request().expect(202);
    });

    it('prices in the wedding’s own currency, and falls back to USD without one', async () => {
      await price('signature', 'USD', 2500);
      const set = (currency: string) =>
        ctx
          .http()
          .patch(`/api/v1/weddings/${weddingId}`)
          .set(owner.auth)
          .send({ currency })
          .expect(200);

      await set('USD');
      const usd = await designs();
      expect(usd.currency).toBe('USD');
      expect(usd.by.heirloom.price).toBe(1000);
      expect(usd.by.signature.price).toBe(2500);
      // Classic has no USD row: free until priced.
      expect(usd.by.classic).toMatchObject({ unlocked: true, price: 0 });

      // No price in euros yet: the USD ones are shown, with their currency.
      await set('EUR');
      const eur = await designs();
      expect(eur.currency).toBe('USD');
      expect(eur.by.heirloom.price).toBe(1000);
      await set('NGN');
      expect((await designs()).currency).toBe('NGN');
    });

    it('lets admins manage prices, and logs it', async () => {
      const admin = await signInAsAdmin(ctx, ADMIN_PHONE);
      const put = (body: Body, as: SignedIn = admin) =>
        ctx
          .http()
          .put('/api/v1/admin/keepsakes/prices')
          .set(as.auth)
          .send(body);

      await put(
        { design: 'heirloom', currency: 'EUR', amount: 1000 },
        owner,
      ).expect(403);
      await put({ design: 'heirloom', currency: 'usd', amount: 1000 }).expect(
        422,
      );
      await put({ design: 'heirloom', currency: 'EUR', amount: -1 }).expect(
        422,
      );
      await put({ design: 'gold', currency: 'EUR', amount: 1 }).expect(422);

      await put({ design: 'heirloom', currency: 'EUR', amount: 1000 }).expect(
        200,
      );
      // Setting it again replaces it.
      const again = await put({
        design: 'heirloom',
        currency: 'EUR',
        amount: 1200,
      }).expect(200);
      expect(again.body.data).toMatchObject({
        design: 'heirloom',
        currency: 'EUR',
        amount: 1200,
      });
      const listed = await ctx
        .http()
        .get('/api/v1/admin/keepsakes/prices')
        .set(admin.auth)
        .expect(200);
      expect(
        (listed.body.data as Body[]).filter((p) => p.currency === 'EUR'),
      ).toHaveLength(1);

      await ctx
        .http()
        .delete('/api/v1/admin/keepsakes/prices/heirloom/EUR')
        .set(admin.auth)
        .expect(204);
      expect(
        await ctx.db.keepsakePrice.count({ where: { currency: 'EUR' } }),
      ).toBe(0);

      const operations = (
        await ctx.db.auditLog.findMany({
          where: { action: 'admin' },
          orderBy: { at: 'asc' },
        })
      ).map((row) => (row.meta as Body).operation);
      expect(operations).toEqual(
        expect.arrayContaining([
          'keepsake_price.set',
          'keepsake_price.removed',
        ]),
      );
    });

    it('logs a grant and a refund, and keeps them to admins', async () => {
      await ctx
        .http()
        .post(`/api/v1/admin/weddings/${weddingId}/keepsake-purchases`)
        .set(owner.auth)
        .send({ design: 'heirloom' })
        .expect(403);
      const { admin, purchase } = await adminGrant('heirloom');
      expect(purchase).toMatchObject({
        design: 'heirloom',
        provider: 'admin',
        amount: 0,
        currency: 'NGN',
        status: 'paid',
      });
      await ctx
        .http()
        .post(`/api/v1/admin/weddings/${weddingId}/keepsake-purchases`)
        .set(admin.auth)
        .send({ design: 'gold' })
        .expect(422);
      await ctx
        .http()
        .post(
          `/api/v1/admin/weddings/${weddingId}/keepsake-purchases/${purchase.id}/refund`,
        )
        .set(admin.auth)
        .expect(200);
      const listed = await ctx
        .http()
        .get(`/api/v1/admin/weddings/${weddingId}/keepsake-purchases`)
        .set(admin.auth)
        .expect(200);
      expect(listed.body.data).toHaveLength(1);
      expect(listed.body.data[0].status).toBe('refunded');

      const operations = (
        await ctx.db.auditLog.findMany({
          where: { weddingId, action: 'admin' },
          orderBy: { at: 'asc' },
        })
      ).map((row) => (row.meta as Body).operation);
      expect(operations).toEqual(
        expect.arrayContaining([
          'wedding.keepsake_granted',
          'wedding.keepsake_refunded',
        ]),
      );
    });

    it('ends with the invitation’s emblem, and each Signature chapter opens with its own', async () => {
      await seedReplies();
      await adminGrant('heirloom');
      await adminGrant('signature');
      const CHAPEL = 'M32 104V62l28-24';
      const CALABASH = 'M18 70h52c0 16';

      // The default emblem is the monogram: the pages keep their own circle.
      // (Two requests here, so the five a day cover the whole test.)
      for (const design of ['heirloom', 'signature']) {
        await request({ design }).expect(202);
        expect(stub().lastHtml).not.toContain('class="emb"');
        expect(stub().lastHtml).not.toContain(CHAPEL);
      }
      expect(stub().lastHtml).toMatch(/class="orn chap"/);

      for (const [id, emblem] of [
        [trad, 'chapel'],
        [white, 'calabash'],
      ]) {
        await ctx
          .http()
          .patch(`/api/v1/invitations/${id}`)
          .set(owner.auth)
          .send({ emblem })
          .expect(200);
      }
      // Classic and Heirloom end with the look-from invitation's emblem.
      for (const design of ['classic', 'heirloom']) {
        await request({ design }).expect(202);
        const html = stub().lastHtml as string;
        expect(html).toMatch(/class="emb"/);
        expect(html).toContain(CHAPEL);
        expect(html).not.toContain(CALABASH);
      }
      // Signature: one per chapter, each invitation's own.
      await request({ design: 'signature' }).expect(202);
      const html = stub().lastHtml as string;
      expect(html.match(/class="orn chap em"/g)).toHaveLength(2);
      expect(html.indexOf(CHAPEL)).toBeGreaterThan(-1);
      expect(html.indexOf(CALABASH)).toBeGreaterThan(html.indexOf(CHAPEL));
    });

    it('makes the Heirloom design once the wedding has it, from the same guests', async () => {
      await seedReplies();
      await request({ design: 'heirloom' }).expect(402);
      await adminGrant('heirloom');

      const made = (await request({ design: 'heirloom' }).expect(202)).body
        .data as Body;
      expect(made).toMatchObject({ design: 'heirloom', status: 'ready' });
      const html = stub().lastHtml as string;
      // One idea per page: cover, numbers, who came (two events), a favourite
      // note, the dance floor, the day (two events), back cover.
      expect(html).toContain('page h2');
      expect(html.match(/data-page/g)).toHaveLength(made.pages);
      expect(html).toContain('The guest book of');
      expect(html).toContain('The day in numbers');
      expect(html).toContain('people came to celebrate');
      expect(html).toContain('Amara Okafor');
      expect(html).toContain('What they wrote');
      expect(html).toContain('Songs they asked for');
      expect(html).toContain('No. 1');
      expect(html).toContain('Ceremony');
      // The small line under a moment, as in the design.
      expect(html).toMatch(/<small>\s*In the main hall\s*<\/small>/);
      expect(html).toMatch(/Made with\s*<span[^>]*>Ọ̀nà\s*<\/span\s*>/);
      // The pattern is vector shapes: an SVG background image would print as a
      // blurry 72 dpi raster.
      expect(html).toContain('adire-tile');
      expect(html).not.toContain('data:image/svg');
      // Names and notes, never contacts or dietary needs.
      expect(html).not.toContain('2348031234567');
      expect(html).not.toContain('amara@example.com');
      expect(html).not.toContain('No sesame');

      // The phone size is its own set of screens, not shrunk pages.
      const phone = (
        await request({ design: 'heirloom', size: 'phone' }).expect(202)
      ).body.data as Body;
      const small = stub().lastHtml as string;
      expect(small).toContain('page h2 ph');
      expect(small).not.toContain('Who came');
      // No back cover at phone size, so the last screen carries the mark.
      expect(small).toMatch(/Made with\s*<span[^>]*>Ọ̀nà\s*<\/span\s*>/);
      expect(phone.pages).toBeLessThan(made.pages);

      // Classic is unchanged.
      await request().expect(202);
      expect(stub().lastHtml).not.toContain('page h2');
    });

    it('makes the Signature book, from the same guests, and nothing private', async () => {
      await seedReplies();
      await request({ design: 'signature' }).expect(402);
      await adminGrant('signature');

      const made = (await request({ design: 'signature' }).expect(202)).body
        .data as Body;
      expect(made).toMatchObject({ design: 'signature', status: 'ready' });
      const html = stub().lastHtml as string;
      expect(html).toContain('page sg');
      expect(html.match(/data-page/g)).toHaveLength(made.pages);
      expect(html).toContain('The guest book of');
      expect(html).toContain('Chapter');
      // Who came, as an index by first letter.
      expect(html).toContain('Who came');
      expect(html).toContain('Amara Okafor');
      expect(html).toContain('In their words');
      expect(html).toContain('The soundtrack');
      expect(html).toContain('adire-tile');
      expect(html).not.toContain('data:image/svg');
      expect(html).toMatch(/<small>\s*In the main hall\s*<\/small>/);
      expect(html).toContain('Ye');
      expect(html).toContain('In numbers');
      expect(html).toContain('No. 1 of 1');
      // The dedication is the cover message.
      expect(html).toContain('With love');
      // Names, notes and songs only.
      expect(html).not.toContain('2348031234567');
      expect(html).not.toContain('amara@example.com');
      expect(html).not.toContain('No sesame');

      const phone = (
        await request({ design: 'signature', size: 'phone' }).expect(202)
      ).body.data as Body;
      expect(stub().lastHtml).toContain('page sg ph');
      expect(phone.pages).toBeLessThan(made.pages);
      // The phone size has no back cover, so its last screen carries the mark.
      expect(stub().lastHtml).toMatch(/Made with\s*<span>Ọ̀nà\s*<\/span\s*>/);
    });

    it('keeps every note in the Signature book, splitting a very long one across pages', async () => {
      await adminGrant('signature');
      const long = 'A very long note. '.repeat(55).trim();
      await guestReplies(
        { name: 'Ada Eze', members: [{ name: 'Ada Eze' }] },
        {
          response: 'attending',
          members: [{ name: 'Ada Eze' }],
          message: long,
        },
      );
      await request({ design: 'signature' }).expect(202);
      const html = stub().lastHtml as string;
      const written = html
        .split('<blockquote')
        .slice(1)
        .map((b) => b.split('</blockquote>')[0]);
      // Several pages of one note, signed once, at the end.
      expect(written.length).toBeGreaterThan(1);
      expect(written.join(' ').match(/note\./g)).toHaveLength(55);
      expect(html.match(/<footer>/g)).toHaveLength(1);
    });

    it('leaves out what was switched off', async () => {
      await seedReplies();
      await adminGrant('heirloom');
      await request({
        design: 'heirloom',
        include: { came: false, notes: false, songs: false, details: false },
      }).expect(202);
      const html = stub().lastHtml as string;
      // Just the cover and the back.
      expect(html.match(/data-page/g)).toHaveLength(2);
      expect(html).not.toContain('Who came');
      expect(html).not.toContain('What they wrote');
    });

    it('is for the couple: planners and strangers can’t see what’s unlocked', async () => {
      const planner = await signInWithPhone(ctx, PLANNER_PHONE);
      await ctx.db.weddingMember.create({
        data: {
          weddingId,
          userId: planner.userId,
          role: 'planner',
          joinedAt: new Date(),
        },
      });
      await entitlement(planner).expect(403);
      await entitlement(await signInWithPhone(ctx, STRANGER_PHONE)).expect(404);
    });
  });

  describe('the keepsake after the wedding', () => {
    const detail = async (as = owner) =>
      (
        await ctx
          .http()
          .get(`/api/v1/weddings/${weddingId}`)
          .set(as.auth)
          .expect(200)
      ).body.data as Body;
    const listed = async (as = owner) =>
      (
        await ctx.http().get('/api/v1/weddings').set(as.auth).expect(200)
      ).body.data.find((w: Body) => w.id === weddingId) as Body;
    const pastDates = () =>
      ctx.db.invitation.updateMany({
        where: { weddingId },
        data: { date: new Date('2026-06-12T00:00:00Z') },
      });

    it('is ready from the day after the last event, for the couple only', async () => {
      // The events are in 2027: nothing to make yet.
      expect((await detail()).keepsakeReady).toBe(false);
      expect((await listed()).keepsakeReady).toBe(false);

      await ctx.db.invitation.update({
        where: { id: trad },
        data: { date: new Date('2026-06-11T00:00:00Z') },
      });
      // One event over, the other still to come.
      expect((await detail()).keepsakeReady).toBe(false);

      await pastDates();
      expect((await detail()).keepsakeReady).toBe(true);
      expect((await listed()).keepsakeReady).toBe(true);

      const planner = await signInWithPhone(ctx, PLANNER_PHONE);
      await ctx.db.weddingMember.create({
        data: {
          weddingId,
          userId: planner.userId,
          role: 'planner',
          joinedAt: new Date(),
        },
      });
      expect((await detail(planner)).keepsakeReady).toBe(false);
      expect((await listed(planner)).keepsakeReady).toBe(false);

      // Never while an event has no date.
      await ctx.db.invitation.update({
        where: { id: white },
        data: { date: null },
      });
      expect((await detail()).keepsakeReady).toBe(false);
    });

    it('stops once the guests are deleted', async () => {
      // The purge emails the couple their guest list first.
      await ctx.db.user.update({
        where: { id: owner.userId },
        data: { email: 'tolu@example.com' },
      });
      await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/parties`)
        .set(owner.auth)
        .send({ name: 'Ngozi Eze', invitationIds: [trad] })
        .expect(201);
      await pastDates();
      await ctx
        .http()
        .patch(`/api/v1/weddings/${weddingId}`)
        .set(owner.auth)
        .send({ retention: 'three_months' })
        .expect(200);
      await ctx.jobs.run('maintenance:retention', {
        now: '2026-09-12T09:00:00Z',
      });
      expect((await detail()).keepsakeReady).toBe(false);
    });

    describe('the morning-after push', () => {
      const PUSH_TOKEN = 'ExponentPushToken[owner-keepsake]';
      const nudges = () =>
        ctx.push.sent.filter(
          (m) => m.to === PUSH_TOKEN && m.body.includes('guest book'),
        );
      // 10:00 in Lagos (UTC+1) the morning after the last event.
      const morning = '2026-06-13T09:00:00Z';

      beforeEach(async () => {
        await ctx
          .http()
          .post('/api/v1/me/push-tokens')
          .set(owner.auth)
          .send({ token: PUSH_TOKEN })
          .expect(204);
        await pastDates();
      });

      it('goes out once, at 10:00 the morning after, to the couple', async () => {
        await ctx.jobs.run('notify:keepsake-ready', {
          now: '2026-06-12T20:00:00Z',
        });
        // The day of the last event, and before 10:00 the next day: not yet.
        await ctx.jobs.run('notify:keepsake-ready', {
          now: '2026-06-13T08:00:00Z',
        });
        expect(nudges()).toHaveLength(0);

        await ctx.jobs.run('notify:keepsake-ready', { now: morning });
        await ctx.jobs.run('notify:keepsake-ready', { now: morning });
        expect(nudges()).toHaveLength(1);
        expect(nudges()[0]).toMatchObject({
          data: { path: `/weddings/${weddingId}/keepsake`, weddingId },
        });
      });

      it('is skipped when a keepsake was already made', async () => {
        await request().expect(202);
        await ctx.jobs.run('notify:keepsake-ready', { now: morning });
        expect(nudges()).toHaveLength(0);
      });

      it('respects the Reminders switch', async () => {
        await ctx
          .http()
          .put(`/api/v1/weddings/${weddingId}/notifications`)
          .set(owner.auth)
          .send({ reminders: false })
          .expect(200);
        await ctx.jobs.run('notify:keepsake-ready', { now: morning });
        expect(nudges()).toHaveLength(0);
      });
    });
  });

  describe('the cover photo', () => {
    const photoUrl = () => `/api/v1/weddings/${weddingId}/keepsakes/photo`;
    const storage = () => ctx.app.get(FileStorage) as LocalFileStorage;

    const image = (
      width = 1400,
      height = 2000,
      format: 'jpeg' | 'png' = 'jpeg',
      options: { orientation?: number; secret?: boolean } = {},
    ) => {
      let pipeline = sharp({
        create: {
          width,
          height,
          channels: 3,
          background: { r: 180, g: 90, b: 40 },
        },
      });
      if (options.secret) {
        pipeline = pipeline.withExif({
          IFD0: { Copyright: 'SECRET-GPS-MARKER' },
        });
      }
      if (options.orientation) {
        pipeline = pipeline.withMetadata({ orientation: options.orientation });
      }
      return format === 'png'
        ? pipeline.png().toBuffer()
        : pipeline.jpeg().toBuffer();
    };

    const upload = (body: Buffer, type = 'image/jpeg', as: SignedIn = owner) =>
      ctx
        .http()
        .put(photoUrl())
        .set(as.auth)
        .set('Content-Type', type)
        .send(body);

    const row = () =>
      ctx.db.keepsakePhoto.findUniqueOrThrow({ where: { weddingId } });

    // The photo is for Signature, so most of these run on a wedding that has it.
    const grantSignature = () =>
      ctx.db.keepsakePurchase.create({
        data: {
          weddingId,
          design: 'signature',
          grantedByUserId: owner.userId,
        },
      });
    beforeEach(async () => {
      await grantSignature();
    });

    it('needs Signature: a locked wedding is refused, and nothing is stored or logged', async () => {
      await ctx.db.keepsakePurchase.deleteMany({ where: { weddingId } });
      const res = await upload(await image()).expect(402);
      expect(res.body).toMatchObject({
        code: 'KEEPSAKE_LOCKED',
        message: 'Unlock Signature to add a cover photo.',
        field: 'design',
      });
      expect(await ctx.db.keepsakePhoto.count()).toBe(0);
      expect(
        await ctx.db.auditLog.count({ where: { action: 'keepsake_photo' } }),
      ).toBe(0);
      // Heirloom doesn't unlock it: each design is separate.
      await ctx.db.keepsakePurchase.create({
        data: {
          weddingId,
          design: 'heirloom',
          grantedByUserId: owner.userId,
        },
      });
      await upload(await image()).expect(402);
    });

    it('still lets a photo be seen and removed after a refund, and keeps it for unlocking again', async () => {
      await upload(await image()).expect(200);
      await ctx.db.keepsakePurchase.updateMany({
        where: { weddingId },
        data: { revokedAt: new Date() },
      });
      await ctx.http().get(photoUrl()).set(owner.auth).expect(200);
      // Locked again: no new photo, but the old one is still there.
      await upload(await image()).expect(402);
      expect(await ctx.db.keepsakePhoto.count()).toBe(1);
      await ctx.db.keepsakePurchase.updateMany({
        where: { weddingId },
        data: { revokedAt: null },
      });
      await ctx.http().get(photoUrl()).set(owner.auth).expect(200);
      await ctx.db.keepsakePurchase.updateMany({
        where: { weddingId },
        data: { revokedAt: new Date() },
      });
      await ctx.http().delete(photoUrl()).set(owner.auth).expect(204);
      expect(await ctx.db.keepsakePhoto.count()).toBe(0);
    });

    it('uploads a photo, keeps a clean print copy and a thumbnail, and never the original', async () => {
      const original = await image(3000, 4200, 'jpeg', { secret: true });
      const res = await upload(original).expect(200);
      expect(res.body.data).toMatchObject({
        width: 3000,
        height: 4200,
        lowRes: false,
      });
      const { photoId, thumbnailUrl } = res.body.data as Body;
      expect(photoId).toEqual(expect.any(String));

      const saved = await row();
      expect(saved.id).toBe(photoId);
      const print = (await storage().get(saved.printKey)) as Buffer;
      const meta = await sharp(print).metadata();
      // Resized for print, kept small, and not a trace of the metadata.
      expect(meta.width).toBeLessThanOrEqual(1800);
      expect(print.length).toBeLessThan(400 * 1024);
      expect(meta.exif).toBeUndefined();
      expect(print.includes(Buffer.from('SECRET-GPS-MARKER'))).toBe(false);
      expect(original.includes(Buffer.from('SECRET-GPS-MARKER'))).toBe(true);

      // The thumbnail is a signed link.
      const thumb = await ctx.http().get(pathOf(thumbnailUrl)).expect(200);
      expect(thumb.headers['content-type']).toContain('image/jpeg');

      const again = await ctx
        .http()
        .get(photoUrl())
        .set(owner.auth)
        .expect(200);
      expect(again.body.data.photoId).toBe(photoId);

      const log = await ctx.db.auditLog.findFirstOrThrow({
        where: { action: 'keepsake_photo' },
      });
      expect(log).toMatchObject({ weddingId, actorUserId: owner.userId });
      expect(log.meta).toEqual({
        change: 'uploaded',
        width: 3000,
        height: 4200,
      });
    });

    it("is in the owner's account export, as the print copy", async () => {
      await upload(await image(1400, 2000)).expect(200);
      const exported = await ctx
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
      const data = JSON.parse(exported.body as string) as Body;
      const cover = data.weddings[0].keepsakeCoverPhoto as Body;
      expect(cover).toMatchObject({
        width: 1400,
        height: 2000,
        contentType: 'image/jpeg',
      });
      const bytes = Buffer.from(cover.base64 as string, 'base64');
      expect((await sharp(bytes).metadata()).format).toBe('jpeg');
      expect(bytes.equals((await storage().get((await row()).printKey))!)).toBe(
        true,
      );
    });

    it('is null in the export when the wedding has no photo', async () => {
      const exported = await ctx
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
      const data = JSON.parse(exported.body as string) as Body;
      expect(data.weddings[0].keepsakeCoverPhoto).toBeNull();
    });

    it('turns a sideways photo upright, flags a small one, and takes a PNG', async () => {
      // Stored 600 wide × 400 tall with "rotate 90°": upright it's 400 × 600.
      const sideways = await image(600, 400, 'jpeg', { orientation: 6 });
      const upright = (await upload(sideways).expect(200)).body.data as Body;
      expect(upright).toMatchObject({ width: 400, height: 600, lowRes: true });

      const png = (
        await upload(await image(1300, 1800, 'png'), 'image/png').expect(200)
      ).body.data as Body;
      expect(png).toMatchObject({ width: 1300, lowRes: false });
    });

    it('replaces the photo and deletes the old files: a wedding has one', async () => {
      const first = (await upload(await image()).expect(200)).body.data as Body;
      const old = await row();
      const second = (await upload(await image(1500, 2100)).expect(200)).body
        .data as Body;

      expect(second.photoId).not.toBe(first.photoId);
      expect(await ctx.db.keepsakePhoto.count({ where: { weddingId } })).toBe(
        1,
      );
      expect(await storage().get(old.printKey)).toBeNull();
      expect(await storage().get(old.thumbnailKey)).toBeNull();
      const now = await row();
      expect(await storage().get(now.printKey)).not.toBeNull();
      expect(now.id).toBe(second.photoId);
    });

    it('removes it, and removing again does no harm', async () => {
      await upload(await image()).expect(200);
      const saved = await row();
      await ctx.http().delete(photoUrl()).set(owner.auth).expect(204);
      expect(await storage().get(saved.printKey)).toBeNull();
      expect(await storage().get(saved.thumbnailKey)).toBeNull();
      const gone = await ctx.http().get(photoUrl()).set(owner.auth).expect(404);
      expect(gone.body.code).toBe('KEEPSAKE_PHOTO_NOT_FOUND');
      await ctx.http().delete(photoUrl()).set(owner.auth).expect(204);
    });

    it('refuses what isn’t a photo, and what is too big', async () => {
      const gif = await sharp({
        create: { width: 20, height: 20, channels: 3, background: '#fff' },
      })
        .gif()
        .toBuffer();
      const wrongType = await upload(gif, 'image/gif').expect(415);
      expect(wrongType.body.code).toBe('UNSUPPORTED_PHOTO');
      // A real GIF behind a JPEG label is caught by what it is, not what it says.
      await upload(gif, 'image/jpeg').expect(415);
      const junk = await upload(
        Buffer.from('not an image'),
        'image/jpeg',
      ).expect(422);
      expect(junk.body.code).toBe('UNREADABLE_PHOTO');
      await upload(Buffer.alloc(11 * 1024 * 1024, 1), 'image/jpeg').expect(413);
      await ctx
        .http()
        .put(photoUrl())
        .set(owner.auth)
        .set('Content-Type', 'application/json')
        .send({ photo: 'x' })
        .expect(415);
      expect(await ctx.db.keepsakePhoto.count()).toBe(0);
    });

    it('is for the couple, and needs a sign-in', async () => {
      await ctx
        .http()
        .put(photoUrl())
        .set('Content-Type', 'image/jpeg')
        .send(await image())
        .expect(401);
      const planner = await signInWithPhone(ctx, PLANNER_PHONE);
      await ctx.db.weddingMember.create({
        data: {
          weddingId,
          userId: planner.userId,
          role: 'planner',
          joinedAt: new Date(),
        },
      });
      await upload(await image(), 'image/jpeg', planner).expect(403);
      await ctx.http().get(photoUrl()).set(planner.auth).expect(403);
      await ctx.http().delete(photoUrl()).set(planner.auth).expect(403);
      const stranger = await signInWithPhone(ctx, STRANGER_PHONE);
      await upload(await image(), 'image/jpeg', stranger).expect(404);
    });

    it('opens the Signature book with the photo, and only that photo', async () => {
      await ctx.db.keepsakePrice.deleteMany();
      await ctx.db.keepsakePrice.create({
        data: { design: 'signature', currency: 'NGN', amount: 0 },
      });
      const { photoId } = (await upload(await image()).expect(200)).body
        .data as Body;

      await request({ design: 'signature', photoId }).expect(202);
      const withPhoto = stub().lastHtml as string;
      expect(withPhoto).toContain('class="photo"');
      expect(withPhoto).toContain('data:image/jpeg;base64,');

      // Without a photoId, the pattern page stays.
      await request({ design: 'signature' }).expect(202);
      expect(stub().lastHtml).not.toContain('class="photo"');

      // Only Signature takes one.
      const wrongDesign = await request({ photoId }).expect(422);
      expect(wrongDesign.body.field).toBe('photoId');

      // A replaced photo is refused rather than swapped in silently.
      await upload(await image(1500, 2100)).expect(200);
      const stale = await request({ design: 'signature', photoId }).expect(409);
      expect(stale.body.code).toBe('KEEPSAKE_PHOTO_REPLACED');

      // So is one that's gone.
      await ctx.http().delete(photoUrl()).set(owner.auth).expect(204);
      await request({ design: 'signature', photoId }).expect(422);
    });

    it('goes with the guests at the retention purge', async () => {
      await ctx.db.user.update({
        where: { id: owner.userId },
        data: { email: 'tolu@example.com' },
      });
      await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/parties`)
        .set(owner.auth)
        .send({ name: 'Ngozi Eze', invitationIds: [trad] })
        .expect(201);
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
      await upload(await image()).expect(200);
      const saved = await row();

      await ctx.jobs.run('maintenance:retention', {
        now: '2026-09-12T09:00:00Z',
      });
      expect(await storage().get(saved.printKey)).toBeNull();
      expect(await storage().get(saved.thumbnailKey)).toBeNull();
      expect(await ctx.db.keepsakePhoto.count({ where: { weddingId } })).toBe(
        0,
      );
    });

    it('goes when a deleted account is purged', async () => {
      await upload(await image()).expect(200);
      const saved = await row();
      await ctx
        .http()
        .delete('/api/v1/me')
        .set(owner.auth)
        .send({ confirm: 'DELETE' })
        .expect(204);
      await ctx.db.user.update({
        where: { id: owner.userId },
        data: { deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) },
      });
      await ctx.db.wedding.update({
        where: { id: weddingId },
        data: { deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) },
      });
      expect(await ctx.app.get(UsersService).purgeDeletedAccounts()).toBe(1);
      expect(await ctx.db.wedding.count({ where: { id: weddingId } })).toBe(0);
      expect(await storage().get(saved.printKey)).toBeNull();
      expect(await storage().get(saved.thumbnailKey)).toBeNull();
    });
  });
});
