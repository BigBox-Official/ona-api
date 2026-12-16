import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { PreviewTokensService } from '../src/domains/public/invitations/services/preview-tokens.service';
import { UsersService } from '../src/domains/global/users/users.service';
import { Constants } from '../src/utils/constants/constants';
import {
  clearDatabase,
  createTestApp,
  signInAndRestore,
  signInAs,
  type SignedIn,
  type TestContext,
} from './support/test-app';
import { TimeHelpers } from '@utils/functions/time-utils';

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
    owner = await signInAs(ctx, OWNER_PHONE);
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
    const helper = await signInAs(ctx, HELPER_PHONE);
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
        currency: 'NGN',
        retention: 'six_months',
        timezone: 'Africa/Lagos',
        role: 'owner',
      });
      // The look lives on each invitation; the wizard's goes on all of them.
      expect(wedding).not.toHaveProperty('theme');
      expect(wedding).not.toHaveProperty('musicTrackId');
      const look = {
        nameStyle: 'great_vibes',
        emblem: 'monogram',
        theme: 'woven',
        palette: 'clay',
        musicTrackId: trackId,
      };
      expect(wedding.invitations).toHaveLength(2);
      expect(wedding.invitations[0]).toMatchObject(look);
      expect(wedding.invitations[1]).toMatchObject(look);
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
      const other = await signInAs(ctx, OTHER_PHONE);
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
      const other = await signInAs(ctx, OTHER_PHONE);
      await createWedding(other);

      const res = await ctx
        .http()
        .get('/api/v1/weddings')
        .set(owner.auth)
        .expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).toMatchObject({ id: mine.id, role: 'owner' });
    });

    it('orders the wedding switcher: upcoming by next event, then past, with stats by role', async () => {
      const day = (n: number) => {
        const d = new Date();
        d.setUTCDate(d.getUTCDate() + n);
        return d.toISOString().slice(0, 10);
      };
      /** One date per invitation, in position order; null for no date. */
      const withDates = async (wedding: Body, dates: (string | null)[]) => {
        for (const [i, invitation] of (
          wedding.invitations as Body[]
        ).entries()) {
          await ctx.db.invitation.update({
            where: { id: invitation.id },
            data: {
              date: dates[i] ? new Date(`${dates[i]}T00:00:00Z`) : null,
              noDateYet: !dates[i],
            },
          });
        }
        return wedding;
      };
      const named = (nameA: string, nameB: string) =>
        createWedding(owner, { nameA, nameB });

      const later = await withDates(await named('Tolu', 'Marco'), [
        day(40),
        day(60),
      ]);
      const soon = await withDates(await named('Ọlá', 'Ben'), [day(10), null]);
      // Its event was 3 days ago: still upcoming for its last week.
      const justDone = await withDates(await named('Ada', 'Chidi'), [
        day(-3),
        null,
      ]);
      const old = await withDates(await named('Kemi', 'Femi'), [
        day(-30),
        day(-29),
      ]);
      const older = await withDates(await named('Ngozi', 'Obi'), [
        day(-90),
        day(-89),
      ]);
      const undated = await withDates(await named('Zara', 'Ian'), [null, null]);

      // Helping on someone else's wedding, with only its white wedding.
      const other = await signInAs(ctx, OTHER_PHONE);
      const helping = await withDates(
        await createWedding(other, { nameA: 'Bisi', nameB: 'Dayo' }),
        [day(20), day(25)],
      );
      const white = helping.invitations[1].id;
      await ctx.db.weddingMember.create({
        data: {
          weddingId: helping.id,
          userId: owner.userId,
          role: 'contributor',
          joinedAt: new Date(),
          quota: 5,
          allowedInvitationIds: [white],
        },
      });
      await ctx
        .http()
        .post(`/api/v1/weddings/${helping.id}/parties`)
        .set(owner.auth)
        .send({ name: 'Mr & Mrs Bello', invitationIds: [white] })
        .expect(201);

      // Two parties invited to the later wedding, one replied.
      const trad = later.invitations[0].id;
      for (const name of ['Okafor family', 'Mr & Mrs Eze']) {
        await ctx
          .http()
          .post(`/api/v1/weddings/${later.id}/parties`)
          .set(owner.auth)
          .send({ name, invitationIds: [trad] })
          .expect(201);
      }
      const [record] = await ctx.db.partyInvitation.findMany({
        where: { invitationId: trad },
      });
      await ctx.db.partyInvitation.update({
        where: { id: record.id },
        data: { response: 'attending', repliedAt: new Date() },
      });

      await ctx.db.weddingMember.updateMany({
        where: { weddingId: older.id, userId: owner.userId },
        data: { hiddenAt: new Date() },
      });

      const list = async (query = '') =>
        (
          await ctx
            .http()
            .get(`/api/v1/weddings${query}`)
            .set(owner.auth)
            .expect(200)
        ).body.data as Body[];

      const weddings = await list();
      expect(weddings.map((w) => w.id)).toEqual([
        justDone.id,
        soon.id,
        helping.id,
        later.id,
        undated.id,
        old.id,
      ]);
      const byId = Object.fromEntries(weddings.map((w) => [w.id, w]));
      expect(byId[later.id]).toMatchObject({
        role: 'owner',
        state: 'upcoming',
        nextEventDate: day(40),
        lastEventDate: day(60),
        hidden: false,
        stat: { replied: 1, invited: 2 },
      });
      expect(byId[justDone.id]).toMatchObject({
        state: 'upcoming',
        nextEventDate: null,
        lastEventDate: day(-3),
      });
      // A contributor's dates are their own events', and their stat is their guests.
      expect(byId[helping.id]).toMatchObject({
        role: 'contributor',
        nextEventDate: day(25),
        stat: { added: 1, quota: 5 },
      });
      expect(byId[helping.id].stat).not.toHaveProperty('replied');
      expect(byId[old.id]).toMatchObject({
        state: 'past',
        stat: { replied: 0, invited: 0 },
      });
      expect(byId[undated.id]).toMatchObject({
        state: 'upcoming',
        nextEventDate: null,
        lastEventDate: null,
      });

      const all = await list('?includeHidden=true');
      expect(all.map((w) => w.id).slice(-2)).toEqual([old.id, older.id]);
      expect(all.at(-1)).toMatchObject({ hidden: true, state: 'past' });

      // Ignoring case and accents.
      expect((await list('?search=ola')).map((w) => w.id)).toEqual([soon.id]);
      expect(await list('?search=nobody')).toEqual([]);
      await ctx
        .http()
        .get('/api/v1/weddings?includeHidden=maybe')
        .set(owner.auth)
        .expect(422);
    });

    it("answers 404 for someone else's wedding and its invitations", async () => {
      const wedding = await createWedding();
      const other = await signInAs(ctx, OTHER_PHONE);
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
        .send({ nameA: 'Tolulope' })
        .expect(200);
      await ctx
        .http()
        .patch(`/api/v1/invitations/${trad.id}`)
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
      const helper = await signInAs(ctx, HELPER_PHONE);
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
    const patchNames = (weddingId: string, names: Body, as = owner) =>
      ctx
        .http()
        .patch(`/api/v1/weddings/${weddingId}`)
        .set(as.auth)
        .send(names);

    it('makes the link name from the names, and keeps the old one working', async () => {
      const wedding = await createWedding();
      const res = await patchNames(wedding.id, {
        nameA: 'Ada',
        nameB: 'Obi',
      }).expect(200);
      expect(res.body.data).toMatchObject({
        nameA: 'Ada',
        nameB: 'Obi',
        slug: 'ada-obi',
      });
      const alias = await ctx.db.slugAlias.findFirstOrThrow();
      expect(alias).toMatchObject({
        weddingId: wedding.id,
        slug: 'tolu-marco',
      });
    });

    it('no longer takes a typed link name', async () => {
      const wedding = await createWedding();
      const res = await patchNames(wedding.id, { slug: 'our-day' }).expect(422);
      expect(res.body.field).toBe('slug');
      const after = await ctx.db.wedding.findUniqueOrThrow({
        where: { id: wedding.id },
      });
      expect(after.slug).toBe('tolu-marco');
      await ctx.http().get('/api/v1/slugs/tolu-marco/available').expect(404);
    });

    it('moves the link only when the names change', async () => {
      const wedding = await createWedding();
      // The same names again, or one of them: nothing moves.
      await patchNames(wedding.id, { nameA: 'Tolu', nameB: 'Marco' }).expect(
        200,
      );
      await patchNames(wedding.id, { nameA: 'Tolu' }).expect(200);
      expect(await ctx.db.slugAlias.count()).toBe(0);

      // A link name set some other way survives a save that changes no names.
      await ctx.db.wedding.update({
        where: { id: wedding.id },
        data: { slug: 'our-day' },
      });
      const same = await patchNames(wedding.id, {
        nameA: 'Tolu',
        nameB: 'Marco',
      }).expect(200);
      expect(same.body.data.slug).toBe('our-day');

      // One name is enough: the other comes from the wedding.
      const one = await patchNames(wedding.id, {
        nameA: 'Toluwani',
      }).expect(200);
      expect(one.body.data).toMatchObject({
        nameB: 'Marco',
        slug: 'toluwani-marco',
      });
    });

    it('adds a number when another wedding has the name, and never takes theirs', async () => {
      await createWedding();
      const other = await signInAs(ctx, OTHER_PHONE);
      const theirs = await createWedding(other, { nameA: 'Ada', nameB: 'Obi' });

      const res = await patchNames(
        theirs.id,
        { nameA: 'Tolu', nameB: 'Marco' },
        other,
      ).expect(200);
      expect(res.body.data.slug).toBe('tolu-marco-2');
      // The number stays while the names stay.
      const again = await patchNames(
        theirs.id,
        { nameA: 'Tolu', nameB: 'Marco' },
        other,
      ).expect(200);
      expect(again.body.data.slug).toBe('tolu-marco-2');
    });

    it("keeps another wedding's old link name out of reach", async () => {
      const wedding = await createWedding();
      await patchNames(wedding.id, { nameA: 'Ada', nameB: 'Obi' }).expect(200);
      // "tolu-marco" is now only an old name of the first wedding.
      const other = await signInAs(ctx, OTHER_PHONE);
      const theirs = await createWedding(other, {
        nameA: 'Kemi',
        nameB: 'Sola',
      });
      const res = await patchNames(
        theirs.id,
        { nameA: 'Tolu', nameB: 'Marco' },
        other,
      ).expect(200);
      expect(res.body.data.slug).toBe('tolu-marco-2');
    });

    it("goes back to the wedding's own old link name before adding a number", async () => {
      const wedding = await createWedding();
      await patchNames(wedding.id, { nameA: 'Ada', nameB: 'Obi' }).expect(200);
      const back = await patchNames(wedding.id, {
        nameA: 'Tolu',
        nameB: 'Marco',
      }).expect(200);
      expect(back.body.data.slug).toBe('tolu-marco');
      const aliases = await ctx.db.slugAlias.findMany();
      expect(aliases.map((a) => a.slug)).toEqual(['ada-obi']);
    });

    it('keeps the link name when the names give nothing usable', async () => {
      const wedding = await createWedding();
      const res = await patchNames(wedding.id, {
        nameA: '李明',
        nameB: '王芳',
      }).expect(200);
      expect(res.body.data).toMatchObject({
        nameA: '李明',
        slug: 'tolu-marco',
      });
      expect(await ctx.db.slugAlias.count()).toBe(0);
    });

    it('still stops at the cap, and saves no names when it does', async () => {
      const wedding = await createWedding();
      for (let i = 1; i <= Constants.MAX_SLUG_ALIASES; i++) {
        await patchNames(wedding.id, {
          nameA: `Tolu${'x'.repeat(i)}`,
          nameB: 'Marco',
        }).expect(200);
      }
      const res = await patchNames(wedding.id, {
        nameA: 'Ada',
        nameB: 'Obi',
      }).expect(409);
      expect(res.body.code).toBe('TOO_MANY_SLUG_CHANGES');
      const after = await ctx.db.wedding.findUniqueOrThrow({
        where: { id: wedding.id },
      });
      expect(after.nameA).toBe(`Tolu${'x'.repeat(Constants.MAX_SLUG_ALIASES)}`);
      // Going back to an old name is still allowed.
      await patchNames(wedding.id, { nameA: 'Tolu' }).expect(200);
    });

    it('gives two weddings that pick the same names different link names', async () => {
      const first = await createWedding();
      const other = await signInAs(ctx, OTHER_PHONE);
      const second = await createWedding(other, { nameA: 'Ada', nameB: 'Obi' });
      const names = { nameA: 'Kemi', nameB: 'Sola' };

      const [one, two] = await Promise.all([
        patchNames(first.id, names).expect(200),
        patchNames(second.id, names, other).expect(200),
      ]);
      expect(
        [one.body.data.slug, two.body.data.slug].sort((a, b) =>
          a.localeCompare(b),
        ),
      ).toEqual(['kemi-sola', 'kemi-sola-2']);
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

    it("gives each invitation its own look, and a new one starts with the first one's", async () => {
      const wedding = await createWedding(owner, {
        emblem: 'rings',
        musicTrackId: trackId,
      });
      const [trad, white] = wedding.invitations;

      const changed = await ctx
        .http()
        .patch(`/api/v1/invitations/${white.id}`)
        .set(owner.auth)
        .send({
          theme: 'indigo',
          palette: 'forest',
          nameStyle: 'pinyon',
          musicTrackId: null,
        })
        .expect(200);
      expect(changed.body.data).toMatchObject({
        theme: 'indigo',
        palette: 'forest',
        nameStyle: 'pinyon',
        emblem: 'rings',
        musicTrackId: null,
      });
      const untouched = await ctx
        .http()
        .get(`/api/v1/invitations/${trad.id}`)
        .set(owner.auth)
        .expect(200);
      expect(untouched.body.data).toMatchObject({
        theme: 'woven',
        palette: 'clay',
        musicTrackId: trackId,
      });

      const added = await ctx
        .http()
        .post(`/api/v1/weddings/${wedding.id}/invitations`)
        .set(owner.auth)
        .send({ kind: 'reception', noDateYet: true })
        .expect(201);
      expect(added.body.data).toMatchObject({
        theme: 'woven',
        palette: 'clay',
        nameStyle: 'great_vibes',
        emblem: 'rings',
        musicTrackId: trackId,
      });

      const badTrack = await ctx
        .http()
        .patch(`/api/v1/invitations/${trad.id}`)
        .set(owner.auth)
        .send({ musicTrackId: randomUUID() })
        .expect(422);
      expect(badTrack.body.field).toBe('musicTrackId');
    });

    it("copies one invitation's look to all the others in one go", async () => {
      const wedding = await createWedding();
      const [trad] = wedding.invitations;
      await ctx
        .http()
        .post(`/api/v1/weddings/${wedding.id}/invitations`)
        .set(owner.auth)
        .send({ kind: 'reception', noDateYet: true })
        .expect(201);
      await ctx
        .http()
        .patch(`/api/v1/invitations/${trad.id}`)
        .set(owner.auth)
        .send({ theme: 'indigo', nameStyle: 'fraunces', emblem: 'chapel' })
        .expect(200);

      const applyLook = (body: Body, as = owner, weddingId = wedding.id) =>
        ctx
          .http()
          .post(`/api/v1/weddings/${weddingId}/invitations/apply-look`)
          .set(as.auth)
          .send(body);

      const res = await applyLook({
        fromInvitationId: trad.id,
        fields: ['theme', 'nameStyle'],
      }).expect(200);
      const invitations = res.body.data as Body[];
      expect(invitations).toHaveLength(3);
      for (const invitation of invitations) {
        expect(invitation).toMatchObject({
          theme: 'indigo',
          nameStyle: 'fraunces',
        });
      }
      // Only the fields asked for.
      expect(invitations.map((i) => i.emblem)).toEqual([
        'chapel',
        'monogram',
        'monogram',
      ]);

      const other = await createWedding();
      const elsewhere = await applyLook(
        { fromInvitationId: other.invitations[0].id, fields: ['theme'] },
        owner,
      ).expect(404);
      expect(elsewhere.body.field).toBe('fromInvitationId');
      await applyLook({ fromInvitationId: trad.id, fields: ['colour'] }).expect(
        422,
      );
      await applyLook({ fromInvitationId: trad.id, fields: [] }).expect(422);

      const contributor = await addMember(wedding.id, 'contributor');
      await applyLook(
        { fromInvitationId: trad.id, fields: ['theme'] },
        contributor,
      ).expect(403);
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
        nameStyle: 'great_vibes',
        theme: 'woven',
        music: { id: trackId, title: 'Ivory Morning' },
        event: { kind: 'traditional', date: '2027-06-11' },
        content: { where: { venue: 'Cathedral Church of Christ' } },
      });
      // Names and currency are read live, so they aren't frozen in it.
      expect(version.content).not.toHaveProperty('nameA');
      expect(version.content).not.toHaveProperty('currency');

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

      // ...and so is a change to this invitation's look...
      await ctx
        .http()
        .patch(`/api/v1/invitations/${id}`)
        .set(owner.auth)
        .send({ theme: 'indigo' })
        .expect(200);
      expect((await getDraft(id)).hasUnpublishedChanges).toBe(true);
      await publish(id).expect(200);

      // ...but the couple's names show straight away, with nothing to publish.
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
      expect(detail.body.data.invitations[0].hasUnpublishedChanges).toBe(false);
      // The look is no longer a wedding-level field.
      await ctx
        .http()
        .patch(`/api/v1/weddings/${wedding.id}`)
        .set(owner.auth)
        .send({ theme: 'indigo' })
        .expect(422);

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

  describe('past weddings', () => {
    const daysAgo = (n: number) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - n);
      return new Date(`${d.toISOString().slice(0, 10)}T00:00:00Z`);
    };
    /** Moves every event of the wedding to `n` days ago. */
    const endedDaysAgo = (weddingId: string, n: number) =>
      ctx.db.invitation.updateMany({
        where: { weddingId },
        data: { date: daysAgo(n), noDateYet: false },
      });

    const join = async (
      weddingId: string,
      phone: string,
      role: 'cohost' | 'planner' | 'contributor',
      rules: Record<string, unknown> = {},
    ) => {
      const user = await signInAs(ctx, phone);
      const member = await ctx.db.weddingMember.create({
        data: {
          weddingId,
          userId: user.userId,
          role,
          joinedAt: new Date(),
          ...rules,
        },
      });
      return { ...user, memberId: member.id };
    };

    it('makes a past wedding read-only for every role, and keeps reads, exports, retention and hiding working', async () => {
      const wedding = await createWedding();
      const [trad, white] = wedding.invitations;
      const cohost = await join(wedding.id, '+2348022220001', 'cohost');
      const planner = await join(wedding.id, '+2348022220002', 'planner');
      const contributor = await join(
        wedding.id,
        '+2348022220003',
        'contributor',
        { allowedInvitationIds: [trad.id], quota: 10 },
      );

      const addParty = async (as: SignedIn, name: string) =>
        (
          await ctx
            .http()
            .post(`/api/v1/weddings/${wedding.id}/parties`)
            .set(as.auth)
            .send({ name, invitationIds: [trad.id] })
            .expect(201)
        ).body.data as Body;
      const hostsGuest = await addParty(owner, 'Okafor family');
      const helpersGuest = await addParty(contributor, 'Mr & Mrs Bello');
      await ctx.db.partyInvitation.updateMany({
        where: { partyId: { in: [hostsGuest.id, helpersGuest.id] } },
        data: { response: 'attending', repliedAt: new Date() },
      });
      const invite = await ctx
        .http()
        .post(`/api/v1/weddings/${wedding.id}/members`)
        .set(owner.auth)
        .send({ role: 'cohost', displayName: 'Kemi', phone: HELPER_PHONE })
        .expect(201);
      const inviteToken = (invite.body.data.inviteUrl as string)
        .split('/')
        .at(-1);

      // Six days after: still upcoming, so still editable.
      await endedDaysAgo(wedding.id, 6);
      await ctx
        .http()
        .patch(`/api/v1/weddings/${wedding.id}`)
        .set(owner.auth)
        .send({ nameA: 'Tolulope' })
        .expect(200);

      await endedDaysAgo(wedding.id, 8);
      const writes: [SignedIn, string, string, Body?][] = [
        [owner, 'patch', `/api/v1/weddings/${wedding.id}`, { nameA: 'T' }],
        [
          owner,
          'post',
          `/api/v1/weddings/${wedding.id}/invitations`,
          { kind: 'reception', noDateYet: true },
        ],
        [owner, 'patch', `/api/v1/invitations/${trad.id}`, { theme: 'indigo' }],
        [owner, 'delete', `/api/v1/invitations/${white.id}`],
        [
          owner,
          'patch',
          `/api/v1/invitations/${trad.id}/draft/sections/thanks`,
          { message: 'Thank you!' },
        ],
        [
          owner,
          'post',
          `/api/v1/weddings/${wedding.id}/invitations/apply-look`,
          { fromInvitationId: trad.id, fields: ['theme'] },
        ],
        [
          owner,
          'post',
          `/api/v1/invitations/${trad.id}/open-links`,
          { label: 'Church group' },
        ],
        [
          owner,
          'post',
          `/api/v1/weddings/${wedding.id}/members`,
          { role: 'planner', displayName: 'Ade', phone: '+2348033334444' },
        ],
        [owner, 'delete', `/api/v1/parties/${hostsGuest.id}`],
        [
          cohost,
          'post',
          `/api/v1/weddings/${wedding.id}/parties/bulk`,
          {
            action: 'mark-sent',
            partyIds: [hostsGuest.id],
            invitationId: trad.id,
          },
        ],
        [
          cohost,
          'patch',
          `/api/v1/parties/${hostsGuest.id}`,
          { name: 'The Okafors' },
        ],
        [planner, 'post', `/api/v1/invitations/${trad.id}/publish`],
        [
          planner,
          'post',
          `/api/v1/weddings/${wedding.id}/parties`,
          { name: 'Late addition' },
        ],
        [
          contributor,
          'post',
          `/api/v1/weddings/${wedding.id}/parties`,
          { name: 'Late addition', invitationIds: [trad.id] },
        ],
        [
          contributor,
          'patch',
          `/api/v1/parties/${helpersGuest.id}`,
          { name: 'The Bellos' },
        ],
        [
          contributor,
          'post',
          `/api/v1/parties/${helpersGuest.id}/invitations/${trad.id}/sent`,
        ],
      ];
      for (const [as, method, path, body] of writes) {
        const req = (ctx.http() as any)[method](path).set(as.auth);
        const res = await (body ? req.send(body) : req);
        expect(res.status, `${method} ${path}`).toBe(409);
        expect(res.body).toMatchObject({
          code: 'WEDDING_ENDED',
          message: "This wedding has ended, so it can't be changed.",
        });
      }
      // A helper invited before can't join afterwards.
      const late = await signInAs(ctx, HELPER_PHONE);
      await ctx
        .http()
        .post('/api/v1/members/join')
        .set(late.auth)
        .send({ token: inviteToken })
        .expect(409);

      // Reads keep working, exports included, until the purge.
      for (const path of [
        `/api/v1/weddings/${wedding.id}/invitations`,
        `/api/v1/invitations/${trad.id}`,
        `/api/v1/invitations/${trad.id}/draft`,
        `/api/v1/invitations/${trad.id}/checklist`,
        `/api/v1/invitations/${trad.id}/open-links`,
        `/api/v1/weddings/${wedding.id}/parties`,
        `/api/v1/parties/${hostsGuest.id}`,
        `/api/v1/parties/${hostsGuest.id}/activity`,
        `/api/v1/weddings/${wedding.id}/members`,
        `/api/v1/weddings/${wedding.id}/summary`,
        `/api/v1/weddings/${wedding.id}/lists/dietary`,
        `/api/v1/weddings/${wedding.id}/duplicates`,
        `/api/v1/weddings/${wedding.id}/export?preset=full`,
      ]) {
        const res = await ctx.http().get(path).set(owner.auth);
        expect(res.status, path).toBe(200);
      }
      await ctx
        .http()
        .post(`/api/v1/weddings/${wedding.id}/realtime-ticket`)
        .set(owner.auth)
        .expect(200);
      await ctx
        .http()
        .post(`/api/v1/invitations/${trad.id}/preview-token`)
        .set(owner.auth)
        .expect(201);

      // Keep is chosen after the wedding; with anything else it's still a write.
      await ctx
        .http()
        .patch(`/api/v1/weddings/${wedding.id}`)
        .set(owner.auth)
        .send({ retention: 'keep' })
        .expect(200);
      await ctx
        .http()
        .patch(`/api/v1/weddings/${wedding.id}`)
        .set(owner.auth)
        .send({ retention: 'one_year', nameB: 'M' })
        .expect(409);

      // Anyone can hide it from their own list, even now.
      await ctx
        .http()
        .post(`/api/v1/weddings/${wedding.id}/hide`)
        .set(contributor.auth)
        .expect(204);
      const contributorList = await ctx
        .http()
        .get('/api/v1/weddings')
        .set(contributor.auth)
        .expect(200);
      expect(contributorList.body.data).toEqual([]);
      const ownerList = await ctx
        .http()
        .get('/api/v1/weddings')
        .set(owner.auth)
        .expect(200);
      expect(ownerList.body.data).toHaveLength(1); // only theirs
      await ctx
        .http()
        .delete(`/api/v1/weddings/${wedding.id}/hide`)
        .set(contributor.auth)
        .expect(204);
      expect(
        (
          await ctx
            .http()
            .get('/api/v1/weddings')
            .set(contributor.auth)
            .expect(200)
        ).body.data[0],
      ).toMatchObject({ id: wedding.id, hidden: false, state: 'past' });
    });

    it('shows each role the past wedding’s summary: hosts all of it, a contributor their own guests', async () => {
      const wedding = await createWedding();
      const [trad] = wedding.invitations;
      const contributor = await join(
        wedding.id,
        '+2348022220003',
        'contributor',
        { allowedInvitationIds: [trad.id] },
      );
      for (const [as, name] of [
        [owner, 'Okafor family'],
        [owner, 'Mr & Mrs Eze'],
        [contributor, 'Mr & Mrs Bello'],
      ] as const) {
        await ctx
          .http()
          .post(`/api/v1/weddings/${wedding.id}/parties`)
          .set(as.auth)
          .send({ name, invitationIds: [trad.id] })
          .expect(201);
      }
      await ctx.db.partyInvitation.updateMany({
        data: { response: 'attending', repliedAt: new Date() },
      });
      const detail = async (as: SignedIn) =>
        (
          await ctx
            .http()
            .get(`/api/v1/weddings/${wedding.id}`)
            .set(as.auth)
            .expect(200)
        ).body.data as Body;

      // Before it's past there's no summary.
      expect((await detail(owner)).guestSummary).toBeNull();
      expect((await detail(owner)).state).toBe('upcoming');

      // An event still without a date keeps the wedding upcoming.
      await ctx.db.invitation.update({
        where: { id: trad.id },
        data: { date: daysAgo(30) },
      });
      expect((await detail(owner)).state).toBe('upcoming');

      await endedDaysAgo(wedding.id, 10);
      const hosts = await detail(owner);
      expect(hosts.state).toBe('past');
      expect(hosts.guestSummary).toMatchObject({
        guestsDeletedOn: null,
        events: [
          { invitationId: trad.id, partiesInvited: 3, partiesAttending: 3 },
          { partiesInvited: 0 },
        ],
      });
      const helper = await detail(contributor);
      expect(helper.guestSummary).toMatchObject({
        guestsDeletedOn: null,
        events: [{ invitationId: trad.id, partiesInvited: 1 }],
      });
      expect(helper.guestSummary.events).toHaveLength(1);
      // The wedding-wide Home is still hosts only.
      await ctx
        .http()
        .get(`/api/v1/weddings/${wedding.id}/summary`)
        .set(contributor.auth)
        .expect(403);

      // After the purge: the stored summary for hosts, nothing for the helper.
      const event = (peopleComing: number) => ({
        invitationId: wedding.invitations[0].id,
        label: 'Traditional',
        partiesInvited: 0,
        partiesAttending: 0,
        partiesDeclined: 0,
        peopleComing,
        adults: peopleComing,
        children: 0,
      });
      const stored = {
        guestsDeletedOn: '2028-01-01T03:30:00.000Z',
        events: [event(212), event(140)],
        topSongs: [],
      };
      await ctx.db.wedding.update({
        where: { id: wedding.id },
        data: { guestSummary: stored },
      });
      expect((await detail(owner)).guestSummary).toEqual(stored);
      expect((await detail(contributor)).guestSummary).toBeNull();

      // The switcher reads the summary, not "0 of 0": the biggest event's
      // people for hosts (never added across events), "summary only" for helpers.
      const switcher = async (as: SignedIn) =>
        (await ctx.http().get('/api/v1/weddings').set(as.auth).expect(200)).body
          .data[0] as Body;
      expect((await switcher(owner)).stat).toEqual({ purged: true, came: 212 });
      expect((await switcher(contributor)).stat).toEqual({ purged: true });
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
      const other = await signInAs(ctx, OTHER_PHONE);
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

      const back = await signInAndRestore(ctx, OWNER_PHONE);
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
      // Their reminder answers go too (stage A has no wedding).
      await ctx.db.nudgeLog.create({
        data: {
          userId: owner.userId,
          stage: 'a',
          step: 'ask',
          answer: 'confusing',
          detail: 'Too many steps',
        },
      });
      await deleteMe(owner);

      const later = new Date(
        Date.now() +
          TimeHelpers.daysToMs(Constants.ACCOUNT_DELETION_GRACE_DAYS + 1),
      );
      await ctx.app.get(UsersService).purgeDeletedAccounts(later);

      expect(await ctx.db.nudgeLog.count()).toBe(0);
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
