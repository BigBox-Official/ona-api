import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { PreviewTokensService } from '../src/domains/public/invitations/services/preview-tokens.service';
import { UsersService } from '../src/domains/global/users/users.service';
import { Constants } from '../src/utils/constants/constants';
import {
  clearDatabase,
  createTestApp,
  signInWithPhone,
  type SignedIn,
  type TestContext,
} from './support/test-app';

const OWNER_PHONE = '+2348012345678';
const OTHER_PHONE = '+2348087654321';
const HELPER_PHONE = '+2348011112222';

type Body = Record<string, any>;

describe('Weddings and invitations (e2e)', () => {
  let ctx: TestContext;
  let owner: SignedIn;
  let trackId: string;

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    owner = await signInWithPhone(ctx, OWNER_PHONE);
    const track = await ctx.db.musicTrack.create({
      data: {
        title: 'Ivory Morning',
        version: 'Solo piano',
        durationSec: 161,
        sampleUrl: 'https://media.example.com/a-sample.m4a',
        opusUrl: 'https://media.example.com/a.opus',
        aacUrl: 'https://media.example.com/a.m4a',
        license: 'test',
      },
    });
    trackId = track.id;
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  const wizard = (overrides: Body = {}): Body => ({
    nameA: 'Tolu',
    nameB: 'Marco',
    timezone: 'Africa/Lagos',
    events: [
      { kind: 'traditional', date: '2027-06-11' },
      { kind: 'white', noDateYet: true },
    ],
    ...overrides,
  });

  const createWedding = async (as = owner, overrides: Body = {}) => {
    const res = await ctx
      .http()
      .post('/api/v1/weddings')
      .set(as.auth)
      .send(wizard(overrides))
      .expect(201);
    return res.body.data as Body;
  };

  /** Adds a member directly: inviting helpers arrives in milestone 6. */
  const addMember = async (
    weddingId: string,
    role: 'cohost' | 'planner' | 'contributor',
  ) => {
    const helper = await signInWithPhone(ctx, HELPER_PHONE);
    await ctx.db.weddingMember.create({
      data: { weddingId, userId: helper.userId, role, joinedAt: new Date() },
    });
    return helper;
  };

  const readyDraft = (draft: Body): Body => ({
    ...draft,
    where: { ...draft.where, venue: 'Cathedral Church of Christ' },
    rsvp: { ...draft.rsvp, replyBy: '2027-05-01' },
  });

  describe('POST /weddings', () => {
    it('creates the wedding, its owner and one invitation per event', async () => {
      const wedding = await createWedding(owner, { musicTrackId: trackId });

      expect(wedding).toMatchObject({
        slug: 'tolu-marco',
        nameA: 'Tolu',
        nameB: 'Marco',
        nameStyle: 'great_vibes',
        emblem: 'monogram',
        theme: 'woven',
        palette: 'clay',
        currency: 'NGN',
        retention: 'six_months',
        timezone: 'Africa/Lagos',
        musicTrackId: trackId,
        role: 'owner',
      });
      expect(wedding.invitations).toHaveLength(2);
      expect(wedding.invitations[0]).toMatchObject({
        slug: 'trad',
        kind: 'traditional',
        date: '2027-06-11',
        noDateYet: false,
        position: 0,
        state: 'draft',
        access: 'anyone',
        hasUnpublishedChanges: false,
      });
      expect(wedding.invitations[1]).toMatchObject({
        slug: 'white',
        date: null,
        noDateYet: true,
        position: 1,
      });
      expect(wedding).not.toHaveProperty('createdById');
      expect(wedding).not.toHaveProperty('clientDraftId');
      expect(wedding.invitations[0]).not.toHaveProperty('draft');

      const member = await ctx.db.weddingMember.findFirstOrThrow();
      expect(member).toMatchObject({ userId: owner.userId, role: 'owner' });
      expect(member.joinedAt).not.toBeNull();
    });

    it("switches on each event's recommended sections, empty", async () => {
      const wedding = await createWedding();
      const [trad, white] = await ctx.db.invitation.findMany({
        orderBy: { position: 'asc' },
      });
      const on = (draft: unknown) =>
        Object.entries(draft as Body)
          .filter(([, section]) => section.shown === true)
          .map(([key]) => key);

      // jsonb keeps keys in its own order.
      expect(on(trad.draft).sort()).toEqual(
        ['where', 'day', 'dress', 'asoebi', 'faq'].sort(),
      );
      expect(on(white.draft).sort()).toEqual(
        ['where', 'day', 'dress', 'stay', 'gifts', 'faq'].sort(),
      );
      expect((trad.draft as Body).day.items).toEqual([]);
      expect(wedding.invitations).toHaveLength(2);
    });

    it('applies wizard sections to the first event only', async () => {
      await createWedding(owner, {
        sections: {
          where: {
            shown: true,
            venue: 'Adeyemi Family House',
            startTime: '14:00',
            showMaps: true,
          },
          dress: {
            shown: true,
            code: 'Aso-ebi',
            custom: [{ hex: '#0f5c4b' }],
          },
        },
      });
      const [trad, white] = await ctx.db.invitation.findMany({
        orderBy: { position: 'asc' },
      });

      expect((trad.draft as Body).where.venue).toBe('Adeyemi Family House');
      // Named by the server from the curated list.
      expect((trad.draft as Body).dress.custom).toEqual([
        { hex: '#0F5C4B', name: 'Emerald' },
      ]);
      expect((white.draft as Body).where.venue).toBeUndefined();
    });

    it('returns the same wedding when a draft is sent again', async () => {
      const draftId = randomUUID();
      const first = await createWedding(owner, { draftId });
      const again = await createWedding(owner, { draftId });

      expect(again.id).toBe(first.id);
      expect(await ctx.db.wedding.count()).toBe(1);
    });

    it('gives each wedding its own link name', async () => {
      const first = await createWedding();
      const other = await signInWithPhone(ctx, OTHER_PHONE);
      const second = await createWedding(other);
      const yoruba = await createWedding(other, {
        nameA: 'Ọlá',
        nameB: 'Ìfẹ́',
      });
      const arabic = await createWedding(other, {
        nameA: 'ليلى',
        nameB: 'كريم',
      });

      expect(first.slug).toBe('tolu-marco');
      expect(second.slug).toBe('tolu-marco-2');
      expect(yoruba.slug).toBe('ola-ife');
      expect(arabic.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    });

    it('names an Other event from its name, and requires one', async () => {
      const res = await ctx
        .http()
        .post('/api/v1/weddings')
        .set(owner.auth)
        .send(wizard({ events: [{ kind: 'other', noDateYet: true }] }))
        .expect(422);
      expect(res.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        field: 'events.0.name',
        message: 'Name this event, like "Thanksgiving service".',
      });

      const wedding = await createWedding(owner, {
        events: [
          { kind: 'other', name: 'Thanksgiving service', noDateYet: true },
        ],
      });
      expect(wedding.invitations[0]).toMatchObject({
        slug: 'thanksgiving-service',
        name: 'Thanksgiving service',
      });
    });

    it.each([
      [
        'a date and no date at once',
        { events: [{ kind: 'white', date: '2027-06-12', noDateYet: true }] },
        'events.0.date',
        'Pick a date, or tick "We don\'t have a date yet", not both.',
      ],
      [
        'the same event twice',
        { events: [{ kind: 'white' }, { kind: 'white' }] },
        'events',
        'Pick each event once.',
      ],
      [
        'a date that does not exist',
        { events: [{ kind: 'white', date: '2027-02-30' }] },
        'events.0.date',
        'Pick a date, like 2027-06-12.',
      ],
      [
        'an unknown time zone',
        { timezone: 'Lagos' },
        'timezone',
        'Pick a time zone, like Africa/Lagos.',
      ],
      [
        'a track not in the library',
        { musicTrackId: randomUUID() },
        'musicTrackId',
        'Pick a track from the library, or choose no music.',
      ],
      ['no events', { events: [] }, 'events', 'Pick at least one event.'],
      ['a missing name', { nameB: '  ' }, 'nameB', 'Add both names.'],
      [
        'an http gift link',
        {
          sections: {
            gifts: {
              shown: true,
              ideas: [{ name: 'Pot', icon: 'pot', url: 'http://shop.ng' }],
              accounts: [],
            },
          },
        },
        'sections.gifts.ideas.0.url',
        'Use a full link that starts with https://',
      ],
    ])('rejects %s', async (_, overrides, field, message) => {
      const res = await ctx
        .http()
        .post('/api/v1/weddings')
        .set(owner.auth)
        .send(wizard(overrides))
        .expect(422);
      expect(res.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        field,
        message,
      });
      expect(await ctx.db.wedding.count()).toBe(0);
    });

    it('needs sign-in', async () => {
      await ctx.http().post('/api/v1/weddings').send(wizard()).expect(401);
    });
  });

  describe('reading weddings', () => {
    it('lists only my weddings, with my role', async () => {
      const mine = await createWedding();
      const other = await signInWithPhone(ctx, OTHER_PHONE);
      await createWedding(other);

      const res = await ctx
        .http()
        .get('/api/v1/weddings')
        .set(owner.auth)
        .expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).toMatchObject({ id: mine.id, role: 'owner' });
    });

    it("answers 404 for someone else's wedding and its invitations", async () => {
      const wedding = await createWedding();
      const other = await signInWithPhone(ctx, OTHER_PHONE);
      const invitationId = wedding.invitations[0].id;

      for (const path of [
        `/api/v1/weddings/${wedding.id}`,
        `/api/v1/weddings/${wedding.id}/invitations`,
        `/api/v1/invitations/${invitationId}`,
        `/api/v1/invitations/${invitationId}/draft`,
      ]) {
        const res = await ctx.http().get(path).set(other.auth).expect(404);
        expect(res.body.code).toBe('NOT_FOUND');
      }
      await ctx
        .http()
        .patch(`/api/v1/weddings/${wedding.id}`)
        .set(other.auth)
        .send({ nameA: 'Mallory' })
        .expect(404);
      await ctx
        .http()
        .post(`/api/v1/invitations/${invitationId}/publish`)
        .set(other.auth)
        .expect(404);
    });
  });

  describe('roles', () => {
    it('lets a planner edit and publish, but not delete or change retention', async () => {
      const wedding = await createWedding();
      const planner = await addMember(wedding.id, 'planner');
      const [trad, white] = wedding.invitations;

      await ctx
        .http()
        .patch(`/api/v1/weddings/${wedding.id}`)
        .set(planner.auth)
        .send({ nameStyle: 'fraunces' })
        .expect(200);
      const draft = await ctx
        .http()
        .get(`/api/v1/invitations/${trad.id}/draft`)
        .set(planner.auth)
        .expect(200);
      await ctx
        .http()
        .put(`/api/v1/invitations/${trad.id}/draft`)
        .set(planner.auth)
        .send(readyDraft(draft.body.data.content))
        .expect(200);
      await ctx
        .http()
        .post(`/api/v1/invitations/${trad.id}/publish`)
        .set(planner.auth)
        .expect(200);

      const retention = await ctx
        .http()
        .patch(`/api/v1/weddings/${wedding.id}`)
        .set(planner.auth)
        .send({ retention: 'keep' })
        .expect(403);
      expect(retention.body).toMatchObject({
        code: 'FORBIDDEN',
        message: 'Only the couple can do that.',
      });
      await ctx
        .http()
        .delete(`/api/v1/invitations/${white.id}`)
        .set(planner.auth)
        .expect(403);
    });

    it('keeps contributors out of invitations and wedding settings', async () => {
      const wedding = await createWedding();
      const contributor = await addMember(wedding.id, 'contributor');
      const invitationId = wedding.invitations[0].id;

      const res = await ctx
        .http()
        .get(`/api/v1/weddings/${wedding.id}`)
        .set(contributor.auth)
        .expect(200);
      expect(res.body.data.role).toBe('contributor');

      await ctx
        .http()
        .get(`/api/v1/weddings/${wedding.id}/invitations`)
        .set(contributor.auth)
        .expect(403);
      await ctx
        .http()
        .get(`/api/v1/invitations/${invitationId}/draft`)
        .set(contributor.auth)
        .expect(403);
      await ctx
        .http()
        .post(`/api/v1/invitations/${invitationId}/publish`)
        .set(contributor.auth)
        .expect(403);
      await ctx
        .http()
        .patch(`/api/v1/weddings/${wedding.id}`)
        .set(contributor.auth)
        .send({ nameA: 'Tolu' })
        .expect(403);
    });

    it("ignores a helper who hasn't joined yet", async () => {
      const wedding = await createWedding();
      const helper = await signInWithPhone(ctx, HELPER_PHONE);
      await ctx.db.weddingMember.create({
        data: { weddingId: wedding.id, userId: helper.userId, role: 'cohost' },
      });

      await ctx
        .http()
        .get(`/api/v1/weddings/${wedding.id}`)
        .set(helper.auth)
        .expect(404);
    });
  });

  describe('link names', () => {
    const patchSlug = (weddingId: string, slug: string, as = owner) =>
      ctx
        .http()
        .patch(`/api/v1/weddings/${weddingId}`)
        .set(as.auth)
        .send({ slug });

    const available = async (slug: string) =>
      (
        await ctx
          .http()
          .get(`/api/v1/slugs/${slug}/available`)
          .set(owner.auth)
          .expect(200)
      ).body.data as Body;

    it('keeps the old link name for the same wedding', async () => {
      const wedding = await createWedding();
      const res = await patchSlug(wedding.id, 'Tolu-And-Marco').expect(200);
      expect(res.body.data.slug).toBe('tolu-and-marco');

      const alias = await ctx.db.slugAlias.findFirstOrThrow();
      expect(alias).toMatchObject({
        weddingId: wedding.id,
        slug: 'tolu-marco',
      });
      expect(await available('tolu-marco')).toMatchObject({
        available: false,
        message: 'That link name is taken. Try another.',
      });

      // Someone else can't take the old one.
      const other = await signInWithPhone(ctx, OTHER_PHONE);
      const theirs = await createWedding(other, { nameA: 'Ada', nameB: 'Obi' });
      const taken = await patchSlug(theirs.id, 'tolu-marco', other).expect(409);
      expect(taken.body).toMatchObject({ code: 'SLUG_TAKEN', field: 'slug' });

      // The couple can take it back, which swaps them.
      await patchSlug(wedding.id, 'tolu-marco').expect(200);
      const aliases = await ctx.db.slugAlias.findMany();
      expect(aliases.map((a) => a.slug)).toEqual(['tolu-and-marco']);
    });

    it('checks format, reserved names and availability', async () => {
      await createWedding();
      expect(await available('tolu-marco')).toMatchObject({ available: false });
      expect(await available('ada-and-obi')).toEqual({
        slug: 'ada-and-obi',
        available: true,
      });
      expect(await available('api')).toMatchObject({
        available: false,
        message: 'That link name is reserved. Try another.',
      });
      expect(await available('no--double')).toMatchObject({
        available: false,
        message: 'Use 3 to 60 lowercase letters, numbers and dashes.',
      });
    });

    it('rejects reserved and badly formed link names on update', async () => {
      const wedding = await createWedding();
      const reserved = await patchSlug(wedding.id, 'admin').expect(422);
      expect(reserved.body).toMatchObject({ field: 'slug' });
      await patchSlug(wedding.id, 'two words').expect(422);
      expect(await ctx.db.slugAlias.count()).toBe(0);
    });

    it('caps how many old link names one wedding keeps', async () => {
      const wedding = await createWedding();
      for (let i = 1; i <= Constants.MAX_SLUG_ALIASES; i++) {
        await patchSlug(wedding.id, `tolu-marco-v${i}`).expect(200);
      }
      const res = await patchSlug(wedding.id, 'one-more').expect(409);
      expect(res.body.code).toBe('TOO_MANY_SLUG_CHANGES');
      // Going back to an old one is still allowed.
      await patchSlug(wedding.id, 'tolu-marco').expect(200);
    });
  });

  describe('invitations', () => {
    it('adds an invitation with its own link name and position', async () => {
      const wedding = await createWedding();
      const res = await ctx
        .http()
        .post(`/api/v1/weddings/${wedding.id}/invitations`)
        .set(owner.auth)
        .send({ kind: 'white', date: '2027-06-20', timezone: 'Europe/London' })
        .expect(201);

      expect(res.body.data).toMatchObject({
        slug: 'white-2',
        kind: 'white',
        date: '2027-06-20',
        timezone: 'Europe/London',
        position: 2,
        weddingId: wedding.id,
      });
    });

    it('sets and clears the date with "We don\'t have a date yet"', async () => {
      const wedding = await createWedding();
      const id = wedding.invitations[0].id;
      const patch = (body: Body) =>
        ctx
          .http()
          .patch(`/api/v1/invitations/${id}`)
          .set(owner.auth)
          .send(body)
          .expect(200);

      expect((await patch({ noDateYet: true })).body.data).toMatchObject({
        date: null,
        noDateYet: true,
      });
      expect((await patch({ date: '2027-07-01' })).body.data).toMatchObject({
        date: '2027-07-01',
        noDateYet: false,
      });
    });

    it('creates an access code once and keeps it', async () => {
      const wedding = await createWedding();
      const id = wedding.invitations[0].id;
      const patch = (body: Body) =>
        ctx
          .http()
          .patch(`/api/v1/invitations/${id}`)
          .set(owner.auth)
          .send(body)
          .expect(200);

      const locked = (await patch({ access: 'code' })).body.data;
      expect(locked.accessCode).toMatch(/^[A-Z]+-[A-Z]+-\d{2}$/);
      await patch({ access: 'anyone' });
      const again = (await patch({ access: 'code' })).body.data;
      expect(again.accessCode).toBe(locked.accessCode);
    });

    it('soft-deletes an invitation, but never the last one', async () => {
      const wedding = await createWedding();
      const [trad, white] = wedding.invitations;

      await ctx
        .http()
        .delete(`/api/v1/invitations/${white.id}`)
        .set(owner.auth)
        .expect(204);
      expect(
        (await ctx.db.invitation.findUniqueOrThrow({ where: { id: white.id } }))
          .deletedAt,
      ).not.toBeNull();
      await ctx
        .http()
        .get(`/api/v1/invitations/${white.id}`)
        .set(owner.auth)
        .expect(404);

      const last = await ctx
        .http()
        .delete(`/api/v1/invitations/${trad.id}`)
        .set(owner.auth)
        .expect(409);
      expect(last.body.code).toBe('LAST_INVITATION');
    });
  });

  describe('drafts', () => {
    const draftPath = (id: string) => `/api/v1/invitations/${id}/draft`;

    it('replaces the whole draft and one section', async () => {
      const wedding = await createWedding();
      const id = wedding.invitations[0].id;
      const { content } = (
        await ctx.http().get(draftPath(id)).set(owner.auth).expect(200)
      ).body.data as Body;

      const put = await ctx
        .http()
        .put(draftPath(id))
        .set(owner.auth)
        .send({
          ...content,
          day: {
            shown: true,
            items: [
              { time: '15:00', title: 'Introduction' },
              { time: '14:00', title: 'Guests arrive' },
            ],
          },
        })
        .expect(200);
      // The couple's order, never re-sorted.
      expect(put.body.data.content.day.items.map((i: Body) => i.title)).toEqual(
        ['Introduction', 'Guests arrive'],
      );

      const patch = await ctx
        .http()
        .patch(`${draftPath(id)}/sections/faq`)
        .set(owner.auth)
        .send({
          shown: true,
          items: [{ question: 'Parking?', answer: 'On site.' }],
        })
        .expect(200);
      expect(patch.body.data.content.faq.items).toEqual([
        { question: 'Parking?', answer: 'On site.' },
      ]);
      // Other sections are untouched.
      expect(patch.body.data.content.day.items).toHaveLength(2);
    });

    it('validates a section against its own shape', async () => {
      const wedding = await createWedding();
      const id = wedding.invitations[0].id;
      const patch = (key: string, body: unknown) =>
        ctx
          .http()
          .patch(`${draftPath(id)}/sections/${key}`)
          .set(owner.auth)
          .send(body as Body);

      const time = await patch('day', {
        shown: true,
        items: [{ time: '4pm', title: 'Ceremony' }],
      }).expect(422);
      expect(time.body).toMatchObject({
        field: 'items.0.time',
        message: 'Use a 24-hour time, like 16:00.',
      });

      const extra = await patch('faq', {
        shown: true,
        items: [],
        hacked: true,
      }).expect(422);
      expect(extra.body.code).toBe('VALIDATION_FAILED');

      const tooMany = await patch('faq', {
        shown: true,
        items: Array.from({ length: 31 }, () => ({
          question: 'Q',
          answer: 'A',
        })),
      }).expect(422);
      expect(tooMany.body.message).toBe(
        "That's a lot of questions. Keep it to 30.",
      );

      await patch('nonsense', {}).expect(422);
      await patch('where', ['not', 'an', 'object']).expect(422);
    });

    it('needs every section when replacing the whole draft', async () => {
      const wedding = await createWedding();
      const res = await ctx
        .http()
        .put(draftPath(wedding.invitations[0].id))
        .set(owner.auth)
        .send({ where: { shown: false, showMaps: true } })
        .expect(422);
      expect(res.body).toMatchObject({ message: 'Send every section.' });
    });
  });

  describe('checklist and publish', () => {
    const publish = (id: string) =>
      ctx.http().post(`/api/v1/invitations/${id}/publish`).set(owner.auth);

    const getDraft = async (id: string) =>
      (
        await ctx
          .http()
          .get(`/api/v1/invitations/${id}/draft`)
          .set(owner.auth)
          .expect(200)
      ).body.data as Body;

    it('lists blockers and warnings', async () => {
      const wedding = await createWedding(owner, {
        events: [{ kind: 'traditional' }],
      });
      const res = await ctx
        .http()
        .get(`/api/v1/invitations/${wedding.invitations[0].id}/checklist`)
        .set(owner.auth)
        .expect(200);

      expect(res.body.data).toEqual({
        canPublish: false,
        blockers: [
          {
            section: 'date',
            message: 'Add the date, or tick "We don\'t have a date yet".',
          },
          {
            section: 'where',
            message: 'Add the venue, or switch Where & when off.',
          },
        ],
        warnings: [
          {
            section: 'rsvp',
            message: 'Add a reply-by date, so guests know when to answer.',
          },
          ...['The day', 'Dress code', 'Aso-ebi', 'FAQ'].map((label, i) => ({
            section: ['day', 'dress', 'asoebi', 'faq'][i],
            message: `${label} is on but empty. Guests won't see it until you fill it in.`,
          })),
        ],
      });
    });

    it('refuses to publish with blockers, saying what to fix', async () => {
      const wedding = await createWedding();
      const res = await publish(wedding.invitations[0].id).expect(422);

      expect(res.body).toEqual({
        success: false,
        statusCode: 422,
        code: 'PUBLISH_BLOCKED',
        message: 'Fix these first, then publish.',
        blockers: [
          {
            section: 'where',
            message: 'Add the venue, or switch Where & when off.',
          },
        ],
      });
      expect(await ctx.db.invitationVersion.count()).toBe(0);
    });

    it('publishes a snapshot and tracks unpublished changes', async () => {
      const wedding = await createWedding(owner, { musicTrackId: trackId });
      const id = wedding.invitations[0].id;
      const draft = await getDraft(id);
      await ctx
        .http()
        .put(`/api/v1/invitations/${id}/draft`)
        .set(owner.auth)
        .send(readyDraft(draft.content))
        .expect(200);

      const live = (await publish(id).expect(200)).body.data;
      expect(live).toMatchObject({
        state: 'live',
        hasUnpublishedChanges: false,
      });
      expect(live.publishedAt).toEqual(expect.any(String));

      const version = await ctx.db.invitationVersion.findFirstOrThrow();
      expect(version.publishedById).toBe(owner.userId);
      expect(version.content).toMatchObject({
        nameA: 'Tolu',
        nameB: 'Marco',
        nameStyle: 'great_vibes',
        theme: 'woven',
        music: { id: trackId, title: 'Ivory Morning' },
        event: { kind: 'traditional', date: '2027-06-11' },
        content: { where: { venue: 'Cathedral Church of Christ' } },
      });

      // Publishing again with nothing changed keeps the same version.
      await publish(id).expect(200);
      expect(await ctx.db.invitationVersion.count()).toBe(1);

      // A section edit is a draft change...
      await ctx
        .http()
        .patch(`/api/v1/invitations/${id}/draft/sections/thanks`)
        .set(owner.auth)
        .send({ message: 'See you there!' })
        .expect(200);
      expect((await getDraft(id)).hasUnpublishedChanges).toBe(true);
      await publish(id).expect(200);
      expect((await getDraft(id)).hasUnpublishedChanges).toBe(false);

      // ...and so is a change to the shared names, until the next publish.
      await ctx
        .http()
        .patch(`/api/v1/weddings/${wedding.id}`)
        .set(owner.auth)
        .send({ nameB: 'Marcus' })
        .expect(200);
      const detail = await ctx
        .http()
        .get(`/api/v1/weddings/${wedding.id}`)
        .set(owner.auth)
        .expect(200);
      expect(detail.body.data.invitations[0].hasUnpublishedChanges).toBe(true);
      // The draft that was never published isn't "live with changes".
      expect(detail.body.data.invitations[1].hasUnpublishedChanges).toBe(false);

      // Access applies at once, so it isn't a pending change.
      await publish(id).expect(200);
      const locked = await ctx
        .http()
        .patch(`/api/v1/invitations/${id}`)
        .set(owner.auth)
        .send({ access: 'code' })
        .expect(200);
      expect(locked.body.data.hasUnpublishedChanges).toBe(false);
      expect(await ctx.db.invitationVersion.count()).toBe(3);
    });
  });

  describe('preview tokens', () => {
    it('issues a token for the invitation that never works as an access token', async () => {
      const wedding = await createWedding();
      const id = wedding.invitations[0].id;
      const res = await ctx
        .http()
        .post(`/api/v1/invitations/${id}/preview-token`)
        .set(owner.auth)
        .expect(201);
      const { token, expiresAt } = res.body.data as Body;

      expect(await ctx.app.get(PreviewTokensService).verify(token)).toBe(id);
      expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());
      await ctx
        .http()
        .get('/api/v1/me')
        .set({ Authorization: `Bearer ${token}` })
        .expect(401);

      // Nor does an access token pass as a preview token.
      expect(
        await ctx.app.get(PreviewTokensService).verify(owner.access),
      ).toBeNull();
      const forged = await ctx.app.get(JwtService).signAsync(
        { inv: id },
        {
          secret: 'test-jwt-access-secret-long-enough-for-validation',
          audience: 'ona-preview',
          issuer: Constants.JWT_ISSUER,
        },
      );
      expect(await ctx.app.get(PreviewTokensService).verify(forged)).toBeNull();
    });
  });

  describe('account deletion', () => {
    const deleteMe = (as: SignedIn) =>
      ctx
        .http()
        .delete('/api/v1/me')
        .set(as.auth)
        .send({ confirm: 'DELETE' })
        .expect(204);

    it("takes the owner's weddings down with the account, and restores them", async () => {
      const wedding = await createWedding();
      const other = await signInWithPhone(ctx, OTHER_PHONE);
      const theirs = await createWedding(other);

      await deleteMe(owner);
      const deleted = await ctx.db.wedding.findUniqueOrThrow({
        where: { id: wedding.id },
      });
      expect(deleted.deletedAt).not.toBeNull();
      expect(
        (await ctx.db.wedding.findUniqueOrThrow({ where: { id: theirs.id } }))
          .deletedAt,
      ).toBeNull();

      // Another deleted account's wedding stays deleted when this one returns.
      await deleteMe(other);

      const back = await signInWithPhone(ctx, OWNER_PHONE);
      const res = await ctx
        .http()
        .get(`/api/v1/weddings/${wedding.id}`)
        .set(back.auth)
        .expect(200);
      expect(res.body.data.id).toBe(wedding.id);
      expect(
        (await ctx.db.wedding.findUniqueOrThrow({ where: { id: theirs.id } }))
          .deletedAt,
      ).not.toBeNull();
    });

    it('purges the weddings with the account after the grace period', async () => {
      await createWedding();
      await deleteMe(owner);

      const later = new Date(
        Date.now() + (Constants.ACCOUNT_DELETION_GRACE_DAYS + 1) * 86_400_000,
      );
      await ctx.app.get(UsersService).purgeDeletedAccounts(later);

      expect(await ctx.db.wedding.count()).toBe(0);
      expect(await ctx.db.invitation.count()).toBe(0);
    });
  });

  describe('music', () => {
    it('lists active tracks without signing in, samples only', async () => {
      await ctx.db.musicTrack.create({
        data: {
          title: 'Retired',
          durationSec: 100,
          sampleUrl: 'https://media.example.com/r.m4a',
          opusUrl: 'https://media.example.com/r.opus',
          aacUrl: 'https://media.example.com/r.m4a',
          license: 'test',
          active: false,
        },
      });

      const res = await ctx.http().get('/api/v1/music').expect(200);
      expect(res.body.data).toEqual([
        {
          id: trackId,
          title: 'Ivory Morning',
          version: 'Solo piano',
          durationSec: 161,
          sampleUrl: 'https://media.example.com/a-sample.m4a',
        },
      ]);
    });
  });
});
