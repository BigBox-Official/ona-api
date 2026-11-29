import { randomUUID } from 'node:crypto';
import { observeOptions } from '../src/config/observe.config';
import type { EnvConfig } from '../src/shared/config/config.service';
import {
  clearDatabase,
  createTestApp,
  signInWithPhone,
  type SignedIn,
  type TestContext,
} from './support/test-app';

const OWNER_PHONE = '+2348012345678';
const PLANNER_PHONE = '+2348011112222';
const CONTRIBUTOR_PHONE = '+2348011113333';
const STRANGER_PHONE = '+2348087654321';

const GUEST_PHONE = '+2348031234567';
const TOKEN = /^[A-Za-z0-9_-]{24}$/;

type Body = Record<string, any>;

describe('Guest book (e2e)', () => {
  let ctx: TestContext;
  let owner: SignedIn;
  let weddingId: string;
  let trad: string;
  let white: string;
  let ownerMemberId: string;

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
          { kind: 'white', noDateYet: true },
        ],
      })
      .expect(201);
    const wedding = res.body.data as Body;
    weddingId = wedding.id;
    [trad, white] = (wedding.invitations as Body[]).map(({ id }) => id);
    const member = await ctx.db.weddingMember.findFirstOrThrow({
      where: { weddingId, userId: owner.userId },
    });
    ownerMemberId = member.id;
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  const parties = `/api/v1/weddings/${'{id}'}/parties`;
  const partiesOf = (id = weddingId) => parties.replace('{id}', id);

  const addParty = async (body: Body, as = owner) => {
    const res = await ctx
      .http()
      .post(partiesOf())
      .set(as.auth)
      .send(body)
      .expect(201);
    return res.body.data as Body;
  };

  const listParties = async (query: Body = {}, as = owner) => {
    const res = await ctx
      .http()
      .get(partiesOf())
      .query(query)
      .set(as.auth)
      .expect(200);
    return res.body as { data: Body[]; pagination: Body };
  };

  const names = (rows: Body[]) => rows.map(({ name }) => name as string);

  const getParty = async (id: string) => {
    const res = await ctx
      .http()
      .get(`/api/v1/parties/${id}`)
      .set(owner.auth)
      .expect(200);
    return res.body.data as Body;
  };

  const patchParty = (id: string, body: Body, as = owner) =>
    ctx.http().patch(`/api/v1/parties/${id}`).set(as.auth).send(body);

  const activityOf = async (id: string, query: Body = {}) => {
    const res = await ctx
      .http()
      .get(`/api/v1/parties/${id}/activity`)
      .query(query)
      .set(owner.auth)
      .expect(200);
    return res.body as { data: Body[]; pagination: Body };
  };

  /** Adds a member directly: inviting helpers arrives in milestone 6. */
  const addMember = async (
    role: 'cohost' | 'planner' | 'contributor',
    phone: string,
  ) => {
    const helper = await signInWithPhone(ctx, phone);
    await ctx.db.weddingMember.create({
      data: { weddingId, userId: helper.userId, role, joinedAt: new Date() },
    });
    return helper;
  };

  /** Replies arrive from the guest page in milestone 4. */
  const setRecord = (partyId: string, invitationId: string, data: Body) =>
    ctx.db.partyInvitation.updateMany({
      where: { partyId, invitationId },
      data,
    });

  const importGuests = (body: Body, as = owner) =>
    ctx
      .http()
      .post(`${partiesOf()}/import`)
      .set(as.auth)
      .send({ importId: randomUUID(), ...body });

  describe('adding a guest', () => {
    it('adds a guest with sensible defaults and a personal link per event', async () => {
      const party = await addParty({
        name: 'Amara Okafor',
        phone: '+234 803 123 4567',
        invitationIds: [trad],
      });

      expect(party).toMatchObject({
        weddingId,
        name: 'Amara Okafor',
        phone: GUEST_PHONE,
        email: null,
        side: 'both',
        // The trad invitation's default plus-ones.
        allowance: 1,
        source: 'host',
        approval: 'none',
        possibleDuplicateOfId: null,
        addedBy: { memberId: ownerMemberId, name: null },
        members: [
          {
            position: 0,
            name: 'Amara Okafor',
            type: 'adult',
            diet: [],
            dietNote: null,
            note: null,
          },
        ],
        invitations: [
          {
            invitationId: trad,
            status: 'not-sent',
            response: 'none',
            sentAt: null,
            attendingCount: 0,
            attendeeIds: [],
          },
        ],
      });
      expect(party.invitations[0].token).toMatch(TOKEN);
      expect(party).not.toHaveProperty('searchText');
      // The personal link comes ready to share: clients never build guest URLs.
      expect(party.invitations[0].url).toBe(
        `http://localhost:3000/i/tolu-marco/p/${party.invitations[0].token}`,
      );

      const { data: activity } = await activityOf(party.id);
      expect(activity).toMatchObject([
        {
          kind: 'added',
          actor: { memberId: ownerMemberId, role: 'owner' },
          meta: { invitationIds: [trad] },
        },
      ]);
    });

    it('takes named members, dietary needs and its own plus-ones', async () => {
      const party = await addParty({
        name: 'Mr & Mrs Adeyemi',
        email: ' Adeyemi@Example.COM ',
        side: 'groom',
        allowance: 3,
        members: [
          { name: 'Tunde Adeyemi' },
          {
            name: 'Bisi Adeyemi',
            diet: ['halal', 'nut_allergy'],
            dietNote: 'Severe',
          },
          { name: 'Dayo', type: 'child' },
        ],
        invitationIds: [trad, white],
      });

      expect(party.email).toBe('adeyemi@example.com');
      expect(party.allowance).toBe(3);
      expect(party.members).toMatchObject([
        { position: 0, name: 'Tunde Adeyemi', type: 'adult' },
        {
          position: 1,
          name: 'Bisi Adeyemi',
          diet: ['halal', 'nut_allergy'],
          dietNote: 'Severe',
        },
        { position: 2, name: 'Dayo', type: 'child' },
      ]);
      const [tradRecord, whiteRecord] = party.invitations as Body[];
      expect([tradRecord.invitationId, whiteRecord.invitationId]).toEqual([
        trad,
        white,
      ]);
      expect(tradRecord.token).not.toBe(whiteRecord.token);
    });

    it('checks guest details', async () => {
      const cases: [Body, string, string][] = [
        [{ name: '  ' }, 'name', 'Add a name.'],
        [
          { name: 'A', phone: '08031234567' },
          'phone',
          'Add the country code, like +234.',
        ],
        [
          { name: 'A', phone: '+23480312' },
          'phone',
          'This number looks too short. Check it and try again.',
        ],
        [
          { name: 'A', email: 'not-an-email' },
          'email',
          'Check the email address, like ada@example.com.',
        ],
        [
          {
            name: 'A',
            allowance: 1,
            members: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
          },
          'allowance',
          'There are 3 guests named, so allow at least 2 plus-ones.',
        ],
        [
          { name: 'A', members: [{ id: randomUUID(), name: 'A' }] },
          'members.0.id',
          'New guests are added without an id.',
        ],
        [
          { name: 'A', members: [{ name: 'A', diet: ['paleo'] }] },
          'members.0.diet',
          'Pick dietary needs from the list.',
        ],
        [
          { name: 'A', invitationIds: [randomUUID()] },
          'invitationIds',
          'Pick events from this wedding.',
        ],
      ];

      for (const [body, field, message] of cases) {
        const res = await ctx
          .http()
          .post(partiesOf())
          .set(owner.auth)
          .send(body)
          .expect(422);
        expect(res.body).toMatchObject({
          code: 'VALIDATION_FAILED',
          field,
          message,
        });
      }
    });

    it("won't invite a party to another wedding's event", async () => {
      const other = await signInWithPhone(ctx, STRANGER_PHONE);
      const res = await ctx
        .http()
        .post('/api/v1/weddings')
        .set(other.auth)
        .send({
          nameA: 'Ada',
          nameB: 'Obi',
          timezone: 'Africa/Lagos',
          events: [{ kind: 'civil', noDateYet: true }],
        })
        .expect(201);
      const theirInvitation = (res.body.data as Body).invitations[0]
        .id as string;

      const bad = await ctx
        .http()
        .post(partiesOf())
        .set(owner.auth)
        .send({ name: 'A', invitationIds: [theirInvitation] })
        .expect(422);
      expect(bad.body.field).toBe('invitationIds');
    });

    it('flags a shared phone number or email and never merges', async () => {
      const first = await addParty({ name: 'Mama Ngozi', phone: GUEST_PHONE });
      const second = await addParty({ name: 'Ngozi Jnr', phone: GUEST_PHONE });
      const third = await addParty({
        name: 'Uncle Emeka',
        email: 'emeka@example.com',
      });
      const fourth = await addParty({
        name: 'Emeka again',
        email: 'EMEKA@example.com',
      });

      expect(first.possibleDuplicateOfId).toBeNull();
      expect(second.possibleDuplicateOfId).toBe(first.id);
      expect(fourth.possibleDuplicateOfId).toBe(third.id);
      const { pagination } = await listParties();
      expect(pagination.total).toBe(4);
    });
  });

  describe('listing', () => {
    it('derives each status and filters by it', async () => {
      const add = (name: string, invitationIds = [trad]) =>
        addParty({ name, invitationIds });
      const notSent = await add('A Not sent');
      const awaiting = await add('B Awaiting');
      const opened = await add('C Opened');
      const attending = await add('D Attending');
      const declined = await add('E Declined');
      const approval = await add('F Needs approval');
      const repliedUnsent = await add('G Replied without being sent');
      await add('H Not invited', []);
      await add('I White only', [white]);

      await ctx
        .http()
        .post(`/api/v1/parties/${awaiting.id}/invitations/${trad}/sent`)
        .set(owner.auth)
        .expect(200);
      await setRecord(opened.id, trad, {
        sentAt: new Date(),
        firstOpenedAt: new Date(),
        lastOpenedAt: new Date(),
      });
      await setRecord(attending.id, trad, {
        sentAt: new Date(),
        response: 'attending',
        repliedAt: new Date(),
      });
      await ctx.db.attendee.create({
        data: {
          partyInvitationId: (
            await ctx.db.partyInvitation.findFirstOrThrow({
              where: { partyId: attending.id },
            })
          ).id,
          memberId: attending.members[0].id,
        },
      });
      await setRecord(declined.id, trad, {
        sentAt: new Date(),
        response: 'declined',
      });
      await setRecord(repliedUnsent.id, trad, { response: 'attending' });
      // An approved reply that's still waiting for the couple shows as needing approval.
      await setRecord(approval.id, trad, { response: 'attending' });
      await ctx.db.party.update({
        where: { id: approval.id },
        data: { approval: 'pending' },
      });

      const expected: Record<string, string[]> = {
        'not-sent': ['A Not sent'],
        awaiting: ['B Awaiting', 'C Opened'],
        opened: ['C Opened'],
        attending: ['D Attending', 'G Replied without being sent'],
        declined: ['E Declined'],
        'needs-approval': ['F Needs approval'],
        'not-invited': ['H Not invited', 'I White only'],
      };
      for (const [status, partyNames] of Object.entries(expected)) {
        const { data } = await listParties({ invitation: trad, status });
        expect({ status, names: names(data) }).toEqual({
          status,
          names: partyNames,
        });
      }

      // The record's status says the same as the filter.
      const { data: all } = await listParties({ invitation: trad });
      const statuses = Object.fromEntries(
        all.map((party) => [
          party.name,
          party.invitations.find((r: Body) => r.invitationId === trad)?.status,
        ]),
      );
      expect(statuses).toEqual({
        'A Not sent': 'not-sent',
        'B Awaiting': 'awaiting',
        'C Opened': 'opened',
        'D Attending': 'attending',
        'E Declined': 'declined',
        'F Needs approval': 'needs-approval',
        'G Replied without being sent': 'attending',
      });
      expect(
        all.find((p) => p.name === 'D Attending')?.invitations[0],
      ).toMatchObject({
        attendingCount: 1,
        attendeeIds: [attending.members[0].id],
      });
      expect(notSent.invitations[0].status).toBe('not-sent');

      // Without an event: a status on any event, and not-invited means invited to nothing.
      expect(names((await listParties({ status: 'not-sent' })).data)).toEqual([
        'A Not sent',
        'I White only',
      ]);
      expect(
        names((await listParties({ status: 'not-invited' })).data),
      ).toEqual(['H Not invited']);
    });

    it('searches every name and the phone number, ignoring accents', async () => {
      await addParty({ name: 'Ọláolúwa Adébáyọ̀', phone: GUEST_PHONE });
      await addParty({
        name: 'The Okafors',
        members: [{ name: 'Ifeoma Okafor' }, { name: 'Chidi Okafor' }],
        allowance: 1,
      });
      await addParty({ name: 'Ada', email: 'ada.lovelace@example.com' });

      const search = async (text: string) =>
        names((await listParties({ search: text })).data);
      expect(await search('olaoluwa')).toEqual(['Ọláolúwa Adébáyọ̀']);
      expect(await search('ADEBAYO')).toEqual(['Ọláolúwa Adébáyọ̀']);
      expect(await search('chidi')).toEqual(['The Okafors']);
      expect(await search('0803 123')).toEqual(['Ọláolúwa Adébáyọ̀']);
      expect(await search('+234 803 123 4567')).toEqual(['Ọláolúwa Adébáyọ̀']);
      expect(await search('lovelace')).toEqual(['Ada']);
      expect(await search('100%')).toEqual([]);
    });

    it('filters by event, side, dietary need and who added them', async () => {
      const planner = await addMember('planner', PLANNER_PHONE);
      await addParty({
        name: 'Bride side',
        side: 'bride',
        invitationIds: [trad],
      });
      await addParty({
        name: 'Groom side',
        side: 'groom',
        invitationIds: [white],
      });
      await addParty({
        name: 'Halal family',
        allowance: 1,
        members: [{ name: 'Musa' }, { name: 'Aisha', diet: ['halal'] }],
      });
      await addParty({ name: 'Added by planner' }, planner);
      const plannerMember = await ctx.db.weddingMember.findFirstOrThrow({
        where: { weddingId, role: 'planner' },
      });

      expect(names((await listParties({ side: 'groom' })).data)).toEqual([
        'Groom side',
      ]);
      expect(names((await listParties({ invitation: white })).data)).toEqual([
        'Groom side',
      ]);
      expect(names((await listParties({ diet: 'halal' })).data)).toEqual([
        'Halal family',
      ]);
      expect(
        names((await listParties({ addedBy: plannerMember.id })).data),
      ).toEqual(['Added by planner']);

      const bad = await ctx
        .http()
        .get(partiesOf())
        .query({ invitation: randomUUID() })
        .set(owner.auth)
        .expect(422);
      expect(bad.body.field).toBe('invitation');
    });

    it('pages through guests by name and by newest, without gaps or repeats', async () => {
      const all = ['Chioma', 'ada', 'Bola', 'Emeka', 'Dayo', 'Femi', 'Gbenga'];
      for (const name of all) await addParty({ name });

      const collect = async (sort: string) => {
        const seen: string[] = [];
        let cursor: string | undefined;
        let pages = 0;
        do {
          const { data, pagination } = await listParties({
            sort,
            limit: 3,
            ...(cursor && { cursor }),
          });
          expect(pagination).toMatchObject({ total: 7, limit: 3 });
          seen.push(...names(data));
          cursor = pagination.nextCursor as string | undefined;
          expect(pagination.hasNextPage).toBe(Boolean(cursor));
          pages++;
        } while (cursor);
        expect(pages).toBe(3);
        return seen;
      };

      const byName = await collect('name');
      expect(byName).toHaveLength(7);
      expect(new Set(byName).size).toBe(7);
      expect(byName).toEqual(names((await listParties({ limit: 100 })).data));
      expect(await collect('added')).toEqual([...all].reverse());

      const bad = await ctx
        .http()
        .get(partiesOf())
        .query({ cursor: 'nonsense' })
        .set(owner.auth)
        .expect(422);
      expect(bad.body).toMatchObject({
        field: 'cursor',
        message: 'That page link has expired. Start again from the top.',
      });
    });

    it('sorts by latest reply or last opened, and either way round', async () => {
      const day = (n: number) => new Date(`2026-11-0${n}T10:00:00Z`);
      const ids: Record<string, string> = {};
      for (const name of ['Ada', 'Bola', 'Chioma', 'Dayo', 'Emeka']) {
        ids[name] = (await addParty({ name, invitationIds: [trad, white] }))
          .id as string;
      }
      await setRecord(ids.Ada, trad, { repliedAt: day(1) });
      await setRecord(ids.Bola, trad, { repliedAt: day(3) });
      await setRecord(ids.Chioma, trad, { repliedAt: day(2) });
      // Emeka's reply on the white wedding is the newest of all.
      await setRecord(ids.Emeka, white, { repliedAt: day(5) });
      await setRecord(ids.Ada, white, { repliedAt: day(0 + 1) });
      await setRecord(ids.Bola, white, { lastOpenedAt: day(4) });
      await setRecord(ids.Ada, trad, { lastOpenedAt: day(2) });

      const ordered = async (query: Body) =>
        names((await listParties({ limit: 100, ...query })).data);

      // Latest on any event; no reply at all (Dayo) comes last.
      expect(await ordered({ sort: 'replied' })).toEqual([
        'Emeka',
        'Bola',
        'Chioma',
        'Ada',
        'Dayo',
      ]);
      expect(await ordered({ sort: 'replied', order: 'asc' })).toEqual([
        'Ada',
        'Chioma',
        'Bola',
        'Emeka',
        'Dayo',
      ]);
      // On one event: Emeka and Dayo have no reply there.
      expect(
        (await ordered({ sort: 'replied', invitation: trad })).slice(0, 3),
      ).toEqual(['Bola', 'Chioma', 'Ada']);
      expect((await ordered({ sort: 'opened' })).slice(0, 2)).toEqual([
        'Bola',
        'Ada',
      ]);
      // On the traditional invitation only Ada was opened.
      expect((await ordered({ sort: 'opened', invitation: trad })).at(0)).toBe(
        'Ada',
      );

      // Pages follow the same order, with no gaps or repeats.
      for (const order of ['desc', 'asc']) {
        const whole = await ordered({ sort: 'replied', order });
        const seen: string[] = [];
        let cursor: string | undefined;
        do {
          const page = await listParties({
            sort: 'replied',
            order,
            limit: 2,
            ...(cursor && { cursor }),
          });
          expect(page.pagination.total).toBe(5);
          seen.push(...names(page.data));
          cursor = page.pagination.nextCursor as string | undefined;
        } while (cursor);
        expect(seen).toEqual(whole);
      }

      // Name and added run backwards too.
      expect(await ordered({ sort: 'name', order: 'desc' })).toEqual([
        'Emeka',
        'Dayo',
        'Chioma',
        'Bola',
        'Ada',
      ]);
      expect(await ordered({ sort: 'added', order: 'asc' })).toEqual([
        'Ada',
        'Bola',
        'Chioma',
        'Dayo',
        'Emeka',
      ]);
      const backwards = await listParties({
        sort: 'name',
        order: 'desc',
        limit: 2,
      });
      expect(
        names(
          (
            await listParties({
              sort: 'name',
              order: 'desc',
              limit: 2,
              cursor: backwards.pagination.nextCursor,
            })
          ).data,
        ),
      ).toEqual(['Chioma', 'Bola']);

      await ctx
        .http()
        .get(partiesOf())
        .query({ order: 'sideways' })
        .set(owner.auth)
        .expect(422);
      await ctx
        .http()
        .get(partiesOf())
        .query({ sort: 'replied', cursor: 'nonsense' })
        .set(owner.auth)
        .expect(422);
    });

    it("hides a deleted invitation's records", async () => {
      const extra = await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/invitations`)
        .set(owner.auth)
        .send({ kind: 'reception', noDateYet: true })
        .expect(201);
      const reception = extra.body.data.id as string;
      const party = await addParty({
        name: 'Kemi',
        invitationIds: [trad, reception],
      });
      await ctx
        .http()
        .delete(`/api/v1/invitations/${reception}`)
        .set(owner.auth)
        .expect(204);

      const after = await getParty(party.id);
      expect(after.invitations.map((r: Body) => r.invitationId)).toEqual([
        trad,
      ]);
      expect(
        names((await listParties({ status: 'not-invited' })).data),
      ).toEqual([]);
    });
  });

  describe('editing', () => {
    it('edits details, members and events, keeping links that stay', async () => {
      const party = await addParty({
        name: 'Amara Okafor',
        phone: GUEST_PHONE,
        allowance: 2,
        members: [{ name: 'Amara Okafor' }, { name: 'Plus One' }],
        invitationIds: [trad],
      });
      const [main] = party.members as Body[];
      const tradToken = party.invitations[0].token as string;

      const res = await patchParty(party.id, {
        phone: null,
        side: 'bride',
        members: [
          { id: main.id, name: 'Amara O.', diet: ['vegan'] },
          { name: 'Kid', type: 'child' },
        ],
        invitationIds: [trad, white],
      }).expect(200);
      const edited = res.body.data as Body;

      expect(edited).toMatchObject({
        name: 'Amara Okafor',
        phone: null,
        side: 'bride',
        allowance: 2,
      });
      expect(edited.members).toMatchObject([
        {
          id: main.id,
          position: 0,
          name: 'Amara O.',
          diet: ['vegan'],
          type: 'adult',
        },
        { position: 1, name: 'Kid', type: 'child' },
      ]);
      expect(edited.members.some((m: Body) => m.name === 'Plus One')).toBe(
        false,
      );
      expect(edited.invitations.map((r: Body) => r.invitationId)).toEqual([
        trad,
        white,
      ]);
      expect(edited.invitations[0].token).toBe(tradToken);
      expect(edited.invitations[1].token).toMatch(TOKEN);

      // Only what was sent changes; search follows the new names.
      await patchParty(party.id, { name: 'Mrs Okafor' }).expect(200);
      const after = await getParty(party.id);
      expect(after).toMatchObject({
        name: 'Mrs Okafor',
        side: 'bride',
        phone: null,
      });
      expect(names((await listParties({ search: 'kid' })).data)).toEqual([
        'Mrs Okafor',
      ]);

      const { data: activity } = await activityOf(party.id);
      const rows = activity.map(({ kind, meta, invitationId }) => ({
        kind,
        meta,
        invitationId,
      }));
      expect(rows[0]).toEqual({
        kind: 'edited',
        meta: { fields: ['name'] },
        invitationId: null,
      });
      // Rows from one edit share a time, so their order between themselves isn't fixed.
      expect(rows.slice(1, 3)).toEqual(
        expect.arrayContaining([
          { kind: 'invited', meta: {}, invitationId: white },
          {
            kind: 'edited',
            meta: { fields: ['phone', 'side', 'members'] },
            invitationId: null,
          },
        ]),
      );
      expect(rows[3]).toEqual({
        kind: 'added',
        meta: { invitationIds: [trad] },
        invitationId: null,
      });
    });

    it('keeps plus-ones at least the named guests, and members within the party', async () => {
      const party = await addParty({
        name: 'A',
        allowance: 1,
        members: [{ name: 'A' }, { name: 'B' }],
      });
      const other = await addParty({ name: 'Other' });

      const tooFew = await patchParty(party.id, { allowance: 0 }).expect(422);
      expect(tooFew.body).toMatchObject({
        field: 'allowance',
        message: 'There are 2 guests named, so allow at least 1 plus-ones.',
      });

      const tooMany = await patchParty(party.id, {
        members: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
      }).expect(422);
      expect(tooMany.body.field).toBe('members');

      const stolen = await patchParty(party.id, {
        members: [{ id: other.members[0].id, name: 'Other' }],
      }).expect(422);
      expect(stolen.body).toMatchObject({
        field: 'members.0.id',
        message: 'Pick a guest from this party.',
      });

      const empty = await patchParty(party.id, { members: [] }).expect(422);
      expect(empty.body).toMatchObject({
        field: 'members',
        message: 'Add the main guest.',
      });

      // Nothing was half-applied.
      expect((await getParty(party.id)).members).toHaveLength(2);
      expect((await getParty(other.id)).members[0].name).toBe('Other');
    });

    it('flags or clears a duplicate when the contact changes', async () => {
      const first = await addParty({ name: 'First', phone: GUEST_PHONE });
      const second = await addParty({ name: 'Second' });

      const flagged = await patchParty(second.id, {
        phone: GUEST_PHONE,
      }).expect(200);
      expect(flagged.body.data.possibleDuplicateOfId).toBe(first.id);
      const cleared = await patchParty(second.id, {
        phone: '+2348039999999',
      }).expect(200);
      expect(cleared.body.data.possibleDuplicateOfId).toBeNull();
    });

    it("asks before taking a party off an event they've replied to", async () => {
      const party = await addParty({
        name: 'Amara',
        invitationIds: [trad, white],
      });
      await setRecord(party.id, trad, {
        response: 'attending',
        repliedAt: new Date(),
      });

      const res = await patchParty(party.id, { invitationIds: [white] }).expect(
        409,
      );
      expect(res.body).toEqual({
        success: false,
        statusCode: 409,
        code: 'REMOVES_REPLIES',
        message:
          "They've already replied to that event. Taking them off removes their reply.",
        removedReplies: [{ invitationId: trad, response: 'attending' }],
      });
      expect((await getParty(party.id)).invitations).toHaveLength(2);

      const confirmed = await patchParty(party.id, {
        invitationIds: [white],
        removeReplies: true,
      }).expect(200);
      expect(
        confirmed.body.data.invitations.map((r: Body) => r.invitationId),
      ).toEqual([white]);

      const { data: activity } = await activityOf(party.id);
      expect(activity[0]).toMatchObject({
        kind: 'uninvited',
        invitationId: trad,
        meta: { hadReplied: true },
      });

      // Taking a party off an event with no reply needs no confirmation.
      await patchParty(party.id, { invitationIds: [] }).expect(200);
    });
  });

  describe('sending, removing and bulk actions', () => {
    it('marks a link sent, safely twice, and undoes it', async () => {
      const party = await addParty({
        name: 'Ngozi Eze',
        invitationIds: [trad],
      });
      const sent = `/api/v1/parties/${party.id}/invitations/${trad}/sent`;

      const first = await ctx.http().post(sent).set(owner.auth).expect(200);
      expect(first.body.data.invitations[0]).toMatchObject({
        status: 'awaiting',
      });
      const sentAt = first.body.data.invitations[0].sentAt as string;
      const again = await ctx.http().post(sent).set(owner.auth).expect(200);
      expect(again.body.data.invitations[0].sentAt).toBe(sentAt);

      const undone = await ctx.http().delete(sent).set(owner.auth).expect(200);
      expect(undone.body.data.invitations[0]).toMatchObject({
        status: 'not-sent',
        sentAt: null,
      });

      const notInvited = await ctx
        .http()
        .post(`/api/v1/parties/${party.id}/invitations/${white}/sent`)
        .set(owner.auth)
        .expect(404);
      expect(notInvited.body.message).toBe(
        "This guest isn't invited to that event.",
      );

      const { data: activity } = await activityOf(party.id);
      expect(activity.map(({ kind }) => kind)).toEqual([
        'unmarked_sent',
        'marked_sent',
        'added',
      ]);
    });

    it('removes a guest softly, and restores them', async () => {
      const party = await addParty({ name: 'Kemi', invitationIds: [trad] });
      await ctx
        .http()
        .delete(`/api/v1/parties/${party.id}`)
        .set(owner.auth)
        .expect(204);

      await ctx
        .http()
        .get(`/api/v1/parties/${party.id}`)
        .set(owner.auth)
        .expect(404);
      await patchParty(party.id, { name: 'X' }).expect(404);
      expect((await listParties()).pagination.total).toBe(0);
      expect(await ctx.db.party.count()).toBe(1);

      const restored = await ctx
        .http()
        .post(`/api/v1/parties/${party.id}/restore`)
        .set(owner.auth)
        .expect(200);
      expect(restored.body.data.invitations[0].token).toBe(
        party.invitations[0].token,
      );
      expect((await listParties()).pagination.total).toBe(1);
      await ctx
        .http()
        .post(`/api/v1/parties/${party.id}/restore`)
        .set(owner.auth)
        .expect(404);

      const { data: activity } = await activityOf(party.id);
      expect(activity.map(({ kind }) => kind)).toEqual([
        'restored',
        'removed',
        'added',
      ]);
    });

    it('acts on selected guests, skipping ones out of reach', async () => {
      const a = await addParty({ name: 'A', invitationIds: [trad] });
      const b = await addParty({ name: 'B', invitationIds: [trad] });
      const c = await addParty({ name: 'C' });
      await ctx
        .http()
        .post(`/api/v1/parties/${a.id}/invitations/${trad}/sent`)
        .set(owner.auth)
        .expect(200);

      const other = await signInWithPhone(ctx, STRANGER_PHONE);
      const theirs = await ctx
        .http()
        .post('/api/v1/weddings')
        .set(other.auth)
        .send({
          nameA: 'Ada',
          nameB: 'Obi',
          timezone: 'Africa/Lagos',
          events: [{ kind: 'civil', noDateYet: true }],
        })
        .expect(201);
      const stranger = await ctx
        .http()
        .post(partiesOf(theirs.body.data.id))
        .set(other.auth)
        .send({ name: 'Not yours' })
        .expect(201);

      const bulk = (body: Body, as = owner) =>
        ctx.http().post(`${partiesOf()}/bulk`).set(as.auth).send(body);
      const ids = [a.id, b.id, c.id, stranger.body.data.id];

      // A was already sent, C isn't on the trad, and the last isn't this wedding's.
      expect(
        (
          await bulk({
            action: 'mark-sent',
            invitationId: trad,
            partyIds: ids,
          }).expect(200)
        ).body.data,
      ).toEqual({ count: 1 });
      expect(
        (
          await bulk({
            action: 'invite',
            invitationId: white,
            partyIds: ids,
          }).expect(200)
        ).body.data,
      ).toEqual({ count: 3 });
      expect(
        (
          await bulk({
            action: 'unmark-sent',
            invitationId: trad,
            partyIds: ids,
          }).expect(200)
        ).body.data,
      ).toEqual({ count: 2 });
      expect(
        (await bulk({ action: 'remove', partyIds: ids }).expect(200)).body.data,
      ).toEqual({ count: 3 });
      expect((await listParties()).pagination.total).toBe(0);
      expect(
        (await bulk({ action: 'restore', partyIds: ids }).expect(200)).body
          .data,
      ).toEqual({ count: 3 });
      expect(
        (await getParty(c.id)).invitations.map((r: Body) => r.invitationId),
      ).toEqual([white]);
      expect(
        await ctx.db.party.count({
          where: { id: stranger.body.data.id, deletedAt: null },
        }),
      ).toBe(1);

      const noEvent = await bulk({ action: 'mark-sent', partyIds: ids }).expect(
        422,
      );
      expect(noEvent.body).toMatchObject({
        field: 'invitationId',
        message: 'Pick an event.',
      });
      const planner = await addMember('planner', PLANNER_PHONE);
      await bulk({ action: 'remove', partyIds: ids }, planner).expect(403);
      await bulk(
        { action: 'mark-sent', invitationId: trad, partyIds: ids },
        planner,
      ).expect(200);

      const { data: activity } = await activityOf(b.id);
      expect(activity.map(({ kind }) => kind)).toEqual([
        'marked_sent',
        'restored',
        'removed',
        'unmarked_sent',
        'invited',
        'marked_sent',
        'added',
      ]);
    });
  });

  describe('roles', () => {
    it('lets planners add and edit but not remove; contributors reach only their own; strangers nothing', async () => {
      const party = await addParty({ name: 'Kemi' });
      const planner = await addMember('planner', PLANNER_PHONE);
      const contributor = await addMember('contributor', CONTRIBUTOR_PHONE);
      const stranger = await signInWithPhone(ctx, STRANGER_PHONE);

      await listParties({}, planner);
      const added = await addParty({ name: 'Planner guest' }, planner);
      await patchParty(party.id, { side: 'groom' }, planner).expect(200);
      const denied = await ctx
        .http()
        .delete(`/api/v1/parties/${party.id}`)
        .set(planner.auth)
        .expect(403);
      expect(denied.body).toMatchObject({
        code: 'FORBIDDEN',
        message: 'Only the couple can remove guests.',
      });

      // A contributor sees only the parties they added: none yet.
      const theirs = await ctx
        .http()
        .get(partiesOf())
        .set(contributor.auth)
        .expect(200);
      expect(theirs.body.pagination.total).toBe(0);
      // A party they didn't add is out of their reach, so it doesn't exist for them.
      await ctx
        .http()
        .get(`/api/v1/parties/${added.id}`)
        .set(contributor.auth)
        .expect(404);
      await patchParty(added.id, { name: 'X' }, contributor).expect(404);
      await ctx
        .http()
        .delete(`/api/v1/parties/${added.id}`)
        .set(contributor.auth)
        .expect(404);
      await ctx
        .http()
        .get(`/api/v1/parties/${added.id}/activity`)
        .set(contributor.auth)
        .expect(404);

      await ctx.http().get(partiesOf()).set(stranger.auth).expect(404);
      const hidden = await ctx
        .http()
        .get(`/api/v1/parties/${party.id}`)
        .set(stranger.auth)
        .expect(404);
      expect(hidden.body.message).toBe("We couldn't find that guest.");
      await patchParty(party.id, { name: 'X' }, stranger).expect(404);
      await ctx
        .http()
        .get(`/api/v1/parties/${party.id}/activity`)
        .set(stranger.auth)
        .expect(404);
    });

    it('shows who did what in the activity log, newest first, a page at a time', async () => {
      const planner = await addMember('planner', PLANNER_PHONE);
      await ctx.db.user.update({
        where: { id: planner.userId },
        data: { name: 'Funmi Planner' },
      });
      const party = await addParty({ name: 'Kemi' });
      await patchParty(party.id, { side: 'groom' }, planner).expect(200);

      const first = await activityOf(party.id, { limit: 1 });
      expect(first.data).toMatchObject([
        { kind: 'edited', actor: { role: 'planner', name: 'Funmi Planner' } },
      ]);
      expect(first.pagination).toMatchObject({ total: 2, hasNextPage: true });
      const second = await activityOf(party.id, {
        limit: 1,
        cursor: first.pagination.nextCursor,
      });
      expect(second.data).toMatchObject([
        { kind: 'added', actor: { role: 'owner' } },
      ]);
      expect(second.pagination.hasNextPage).toBe(false);
    });
  });

  describe('bulk import', () => {
    it('adds good rows, sends back ones to fix, and reports ones already on the list', async () => {
      const existing = await addParty({
        name: 'Already here',
        phone: GUEST_PHONE,
      });

      const res = await importGuests({
        rows: [
          { name: 'Ngozi Eze', phone: '0803 111 2222' },
          { name: '', phone: '+2348030000000' },
          { name: 'Bola', phone: '0803 222' },
          { name: 'Same number', phone: '08031234567' },
          { name: 'Same as row 0', phone: '+234 803 111 2222' },
          {
            name: 'Shares a phone',
            phone: '08031234567',
            allowDuplicate: true,
          },
          {
            name: 'Ada',
            email: ' ADA@Example.com ',
            plusOnes: 3,
            side: 'groom',
          },
          { name: 'Bad email', email: 'nope' },
          { name: 'Too many', plusOnes: 50 },
        ],
        defaults: { side: 'bride', invitationIds: [trad], assumeCountry: 'NG' },
      }).expect(201);

      const { added, results } = res.body.data as {
        added: number;
        results: Body[];
      };
      expect(added).toBe(3);
      expect(
        results.map(({ row, outcome, field, message }) => ({
          row,
          outcome,
          field,
          message,
        })),
      ).toEqual([
        { row: 0, outcome: 'added', field: undefined, message: undefined },
        { row: 1, outcome: 'needs-fix', field: 'name', message: 'Add a name.' },
        {
          row: 2,
          outcome: 'needs-fix',
          field: 'phone',
          message: 'This number looks too short. Check it and try again.',
        },
        { row: 3, outcome: 'duplicate', field: undefined, message: undefined },
        { row: 4, outcome: 'duplicate', field: undefined, message: undefined },
        { row: 5, outcome: 'added', field: undefined, message: undefined },
        { row: 6, outcome: 'added', field: undefined, message: undefined },
        {
          row: 7,
          outcome: 'needs-fix',
          field: 'email',
          message: 'Check the email address, like ada@example.com.',
        },
        {
          row: 8,
          outcome: 'needs-fix',
          field: 'plusOnes',
          message: 'Plus-ones can go up to 20.',
        },
      ]);
      expect(results[3].partyId).toBe(existing.id);
      expect(results[4].partyId).toBe(results[0].partyId);

      const ngozi = await getParty(results[0].partyId);
      expect(ngozi).toMatchObject({
        phone: '+2348031112222',
        side: 'bride',
        allowance: 1,
        source: 'import',
        addedBy: { memberId: ownerMemberId },
        members: [{ position: 0, name: 'Ngozi Eze' }],
        invitations: [{ invitationId: trad, status: 'not-sent' }],
      });
      expect(ngozi.invitations[0].token).toMatch(TOKEN);
      expect(await getParty(results[5].partyId)).toMatchObject({
        possibleDuplicateOfId: existing.id,
      });
      expect(await getParty(results[6].partyId)).toMatchObject({
        email: 'ada@example.com',
        side: 'groom',
        allowance: 3,
      });
      expect((await activityOf(results[0].partyId)).data).toMatchObject([
        { kind: 'added', meta: { via: 'import', invitationIds: [trad] } },
      ]);

      // Without assuming a country, a local number needs its code.
      const local = await importGuests({
        rows: [{ name: 'Local', phone: '08035556666' }],
      }).expect(201);
      expect(local.body.data.results[0]).toMatchObject({
        outcome: 'needs-fix',
        field: 'phone',
        message: 'Add the country code, like +234.',
      });
    });

    it('checks rows before importing, adding nothing', async () => {
      const existing = await addParty({
        name: 'Already here',
        phone: GUEST_PHONE,
        email: 'here@example.com',
      });
      const check = (body: Body, as = owner) =>
        ctx.http().post(`${partiesOf()}/import/check`).set(as.auth).send(body);

      const res = await check({
        rows: [
          { name: 'Fresh', phone: '0803 111 2222' },
          { phone: '+2348031112222' },
          { email: 'Here@Example.com' },
          { name: 'Same number', phone: '08031234567' },
          { name: 'Bad email', email: 'nope' },
          { name: 'Short', phone: '0803 222' },
          { name: '', plusOnes: 3 },
        ],
        defaults: { assumeCountry: 'NG' },
      }).expect(200);
      expect(res.body.data.results).toEqual([
        { row: 0, outcome: 'ok' },
        { row: 1, outcome: 'ok' },
        {
          row: 2,
          outcome: 'duplicate',
          partyId: existing.id,
          partyName: 'Already here',
        },
        {
          row: 3,
          outcome: 'duplicate',
          partyId: existing.id,
          partyName: 'Already here',
        },
        {
          row: 4,
          outcome: 'needs-fix',
          field: 'email',
          message: 'Check the email address, like ada@example.com.',
        },
        {
          row: 5,
          outcome: 'needs-fix',
          field: 'phone',
          message: 'This number looks too short. Check it and try again.',
        },
        { row: 6, outcome: 'ok' },
      ]);
      expect((await listParties()).pagination.total).toBe(1);

      // The import says the same about the same rows.
      const imported = await importGuests({
        rows: [{ name: 'Same number', phone: '08031234567' }],
        defaults: { assumeCountry: 'NG', invitationIds: [trad] },
      }).expect(201);
      expect(imported.body.data.results[0].outcome).toBe('duplicate');

      // A helper who adds their own guests never learns who the couple has.
      const contributor = await addMember('contributor', CONTRIBUTOR_PHONE);
      await ctx.db.weddingMember.updateMany({
        where: { weddingId, userId: contributor.userId },
        data: { allowedInvitationIds: [trad] },
      });
      const theirs = await check(
        { rows: [{ name: 'Same number', phone: GUEST_PHONE }] },
        contributor,
      ).expect(200);
      expect(theirs.body.data.results).toEqual([{ row: 0, outcome: 'ok' }]);

      await check({ rows: [] }).expect(422);
      const stranger = await signInWithPhone(ctx, '+2348039990001');
      await check({ rows: [{ name: 'X' }] }, stranger).expect(404);
    });

    it('adds nothing twice when the app retries an import', async () => {
      const body = {
        importId: randomUUID(),
        rows: [
          { name: 'No phone' },
          { name: 'Has phone', phone: '+2348031112222' },
          { name: '' },
        ],
      };
      const first = await importGuests(body).expect(201);
      // The couple removed one in between: the retry still doesn't bring it back.
      await ctx
        .http()
        .delete(`/api/v1/parties/${first.body.data.results[0].partyId}`)
        .set(owner.auth)
        .expect(204);
      const retry = await importGuests(body).expect(201);

      expect(retry.body.data).toEqual(first.body.data);
      expect(await ctx.db.party.count()).toBe(2);
    });

    it('takes a big guest list in one go, and caps its size', async () => {
      const rows = Array.from({ length: 1500 }, (_, i) => ({
        name: `Guest number ${i} with a fairly long family name`,
        phone: `+234803${String(i).padStart(7, '0')}`,
        email: `guest.number.${i}@example.com`,
      }));
      expect(JSON.stringify({ rows }).length).toBeGreaterThan(100 * 1024);

      const res = await importGuests({
        rows,
        defaults: { invitationIds: [trad, white] },
      }).expect(201);
      expect(res.body.data.added).toBe(1500);
      expect(await ctx.db.partyInvitation.count()).toBe(3000);
      expect(
        (await listParties({ search: 'guest number 1499' })).pagination.total,
      ).toBe(1);

      const tooMany = await importGuests({
        rows: Array.from({ length: 2001 }, () => ({ name: 'X' })),
      }).expect(422);
      expect(tooMany.body).toMatchObject({
        field: 'rows',
        message: 'Import up to 2000 guests at a time.',
      });

      // Other routes keep the normal body limit.
      await ctx
        .http()
        .post(partiesOf())
        .set(owner.auth)
        .send({ name: 'x'.repeat(200 * 1024) })
        .expect(413);
    });
  });

  describe('invitations', () => {
    it('says how many replies a date change affects', async () => {
      const coming = await addParty({ name: 'Coming', invitationIds: [trad] });
      const notComing = await addParty({
        name: 'Not coming',
        invitationIds: [trad],
      });
      await addParty({ name: 'No reply', invitationIds: [trad] });
      const removed = await addParty({
        name: 'Removed',
        invitationIds: [trad],
      });
      await setRecord(coming.id, trad, { response: 'attending' });
      await setRecord(notComing.id, trad, { response: 'declined' });
      await setRecord(removed.id, trad, { response: 'attending' });
      await ctx
        .http()
        .delete(`/api/v1/parties/${removed.id}`)
        .set(owner.auth)
        .expect(204);

      const moved = await ctx
        .http()
        .patch(`/api/v1/invitations/${trad}`)
        .set(owner.auth)
        .send({ date: '2027-07-02' })
        .expect(200);
      expect(moved.body.data).toMatchObject({
        date: '2027-07-02',
        affectedReplies: 2,
      });

      const other = await ctx
        .http()
        .patch(`/api/v1/invitations/${trad}`)
        .set(owner.auth)
        .send({ access: 'code' })
        .expect(200);
      expect(other.body.data).not.toHaveProperty('affectedReplies');
    });
  });

  it('keeps guest searches out of telemetry', () => {
    const { queryParamsObfuscateRegex } = observeOptions({
      observe: { appKey: 'k', appSecret: 's' },
      environment: 'production',
    } as EnvConfig).http;
    expect(
      `/api/v1/weddings/w/parties?side=bride&search=Amara%20Okafor&limit=20`.replace(
        queryParamsObfuscateRegex,
        '***',
      ),
    ).toBe('/api/v1/weddings/w/parties?side=bride&search=***&limit=20');
  });
});
