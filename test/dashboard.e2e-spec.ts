import { randomUUID } from 'node:crypto';
import {
  request as httpRequest,
  type IncomingMessage,
  type Server,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { RSVP_STATUSES } from '../src/ona-domain/status';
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
const BROWSER =
  'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';

type Body = Record<string, any>;

describe('Dashboard (e2e)', () => {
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
    for (const id of [trad, white]) await publish(id);
  });

  afterEach(async () => {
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
        where: { ...content.where, venue: 'The Gardens' },
        rsvp: { ...content.rsvp, replyBy: '2027-05-01' },
      })
      .expect(200);
    await ctx
      .http()
      .post(`/api/v1/invitations/${invitationId}/publish`)
      .set(owner.auth)
      .expect(200);
  }

  const addParty = async (body: Body) => {
    const res = await ctx
      .http()
      .post(`/api/v1/weddings/${weddingId}/parties`)
      .set(owner.auth)
      .send({ invitationIds: [trad], ...body })
      .expect(201);
    const party = res.body.data as Body;
    const tokenFor = (invitationId: string) =>
      (party.invitations as Body[]).find((r) => r.invitationId === invitationId)
        ?.token as string;
    return { party, tokenFor };
  };

  const reply = (body: Body) =>
    ctx
      .http()
      .post('/api/v1/public/rsvp')
      .set('user-agent', BROWSER)
      .send(body)
      .expect(200);

  const get = async (path: string, as = owner) =>
    (
      await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}${path}`)
        .set(as.auth)
        .expect(200)
    ).body.data;

  const markSent = (partyId: string, invitationId: string) =>
    ctx
      .http()
      .post(`/api/v1/parties/${partyId}/invitations/${invitationId}/sent`)
      .set(owner.auth)
      .expect(200);

  /** A small wedding with one party in every status on the trad. */
  async function seedStatuses() {
    const coming = await addParty({
      name: 'Okafor family',
      side: 'bride',
      allowance: 2,
      invitationIds: [trad, white],
      members: [
        { name: 'Amara Okafor' },
        { name: 'Chidi Okafor' },
        { name: 'Ada Okafor', type: 'child' },
      ],
    });
    await reply({
      token: coming.tokenFor(trad),
      response: 'attending',
      members: [
        { name: 'Amara Okafor', diet: ['vegetarian'] },
        {
          name: 'Chidi Okafor',
          diet: ['halal', 'other'],
          dietNote: 'No pork, no sesame',
        },
        { name: 'Ada Okafor', type: 'child' },
      ],
      song: {
        rawText: 'Essence — Wizkid',
        title: 'Essence',
        artist: 'Wizkid',
        provider: 'itunes',
        providerId: '1525',
      },
      message: 'So happy for you!',
    });
    await reply({
      token: coming.tokenFor(white),
      response: 'attending',
      members: [{ name: 'Amara Okafor', diet: ['vegetarian'] }],
    });

    const declined = await addParty({
      name: 'Bello',
      side: 'groom',
      members: [{ name: 'Kemi Bello' }],
    });
    await reply({
      token: declined.tokenFor(trad),
      response: 'declined',
      members: [{ name: 'Kemi Bello' }],
      message: 'Sorry!',
    });

    const opened = await addParty({
      name: 'Adeyemi',
      members: [{ name: 'Tunde Adeyemi' }],
    });
    await markSent(opened.party.id, trad);
    await ctx
      .http()
      .post('/api/v1/public/opened')
      .set('user-agent', BROWSER)
      .send({ token: opened.tokenFor(trad), deviceId: 'device-aaaaaaaa' })
      .expect(204);

    const awaiting = await addParty({
      name: 'Eze',
      allowance: 1,
      members: [{ name: 'Obi Eze' }],
    });
    await markSent(awaiting.party.id, trad);

    const notSent = await addParty({
      name: 'Musa',
      members: [{ name: 'Sani Musa' }],
    });

    // An open-link guest waiting for approval: their song doesn't count yet.
    const link = await ctx
      .http()
      .post(`/api/v1/invitations/${trad}/open-links`)
      .set(owner.auth)
      .send({ label: 'Office', requiresApproval: true })
      .expect(201);
    await reply({
      openLinkCode: link.body.data.code,
      response: 'attending',
      members: [{ name: 'Zainab Ali', diet: ['vegan'] }],
      contact: { phone: '+2348039998888' },
      song: {
        rawText: 'Essence — Wizkid',
        title: 'Essence',
        artist: 'Wizkid',
        provider: 'itunes',
        providerId: '1525',
      },
    });

    // A second request for the same song, and one typed freely.
    const second = await addParty({
      name: 'Nwosu',
      members: [{ name: 'Ifeoma Nwosu' }],
    });
    await reply({
      token: second.tokenFor(trad),
      response: 'attending',
      members: [{ name: 'Ifeoma Nwosu' }],
      song: {
        rawText: 'Essence — Wizkid',
        title: 'Essence',
        artist: 'Wizkid',
        provider: 'itunes',
        providerId: '1525',
      },
    });
    const typed = await addParty({
      name: 'Danjuma',
      members: [{ name: 'Hauwa Danjuma' }],
    });
    await reply({
      token: typed.tokenFor(trad),
      response: 'attending',
      members: [{ name: 'Hauwa Danjuma', diet: ['vegetarian'] }],
      song: { rawText: 'Our first dance song' },
    });
    return { coming, declined, opened, awaiting, notSent, second, typed };
  }

  describe('summary', () => {
    it('counts each event the same way the guest list filters do', async () => {
      await seedStatuses();
      await ctx
        .http()
        .patch(`/api/v1/invitations/${trad}`)
        .set(owner.auth)
        .send({ capacity: 120 })
        .expect(200);

      const summary = await get(`/summary`);
      const card = (summary.events as Body[]).find(
        (e) => e.invitationId === trad,
      ) as Body;
      expect(card).toMatchObject({
        kind: 'traditional',
        date: '2027-06-11',
        replyBy: '2027-05-01',
        capacity: 120,
        partiesInvited: 8,
        partiesReplied: 4,
        peopleComing: 5, // 3 Okafors + Ifeoma + Hauwa; the pending reply doesn't count
        statuses: {
          attending: 3,
          declined: 1,
          awaiting: 1,
          opened: 1,
          notSent: 1,
          needsApproval: 1,
        },
      });
      // 1 + allowance for every party not declined; parties added without
      // plus-ones get the event's default of 1.
      expect(card.seatsInvited).toBe(3 + 2 + 2 + 2 + 2 + 2 + 2);
      expect(typeof card.daysToReplyBy).toBe('number');

      // Every status count matches the list's own filter for that event.
      const statusKey: Record<string, string> = {
        attending: 'attending',
        declined: 'declined',
        opened: 'opened',
        'not-sent': 'notSent',
        'needs-approval': 'needsApproval',
      };
      for (const status of RSVP_STATUSES) {
        const list = await ctx
          .http()
          .get(`/api/v1/weddings/${weddingId}/parties`)
          .query({ invitation: trad, status })
          .set(owner.auth)
          .expect(200);
        const total = list.body.pagination.total as number;
        if (status === 'awaiting') {
          expect(total).toBe(card.statuses.awaiting + card.statuses.opened);
        } else if (status === 'not-invited') {
          continue;
        } else {
          expect(total, status).toBe(card.statuses[statusKey[status]]);
        }
      }

      expect(summary.needsAttention).toEqual({
        approvals: 1,
        duplicates: 0,
        openedNotReplied: 1,
        notSent: 1,
        contributors: [],
      });
      expect((summary.latestReplies as Body[])[0]).toMatchObject({
        partyName: 'Danjuma',
        invitationId: trad,
        response: 'attending',
        attending: 1,
        changed: false,
      });

      const scoped = await get(`/summary?invitation=${white}`);
      expect(scoped.events).toHaveLength(1);
      expect(scoped.events[0]).toMatchObject({
        invitationId: white,
        peopleComing: 1,
        partiesInvited: 1,
      });
      expect(scoped.needsAttention.notSent).toBe(0);
    });

    it('is for the couple and their planner only', async () => {
      const planner = await signInWithPhone(ctx, PLANNER_PHONE);
      const contributor = await signInWithPhone(ctx, CONTRIBUTOR_PHONE);
      for (const [helper, role] of [
        [planner, 'planner'],
        [contributor, 'contributor'],
      ] as const) {
        await ctx.db.weddingMember.create({
          data: {
            weddingId,
            userId: helper.userId,
            role,
            joinedAt: new Date(),
          },
        });
      }
      const stranger = await signInWithPhone(ctx, STRANGER_PHONE);
      await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}/summary`)
        .set(planner.auth)
        .expect(200);
      for (const path of [
        '/summary',
        '/lists/dietary',
        '/lists/songs',
        '/export?preset=full',
        '/duplicates',
      ]) {
        await ctx
          .http()
          .get(`/api/v1/weddings/${weddingId}${path}`)
          .set(contributor.auth)
          .expect(403);
        await ctx
          .http()
          .get(`/api/v1/weddings/${weddingId}${path}`)
          .set(stranger.auth)
          .expect(404);
      }
    });
  });

  describe('lists', () => {
    it('groups dietary needs of people coming, counting each person once across events', async () => {
      await seedStatuses();
      const dietary = await get('/lists/dietary');
      expect(dietary.coming).toBe(5);
      expect(dietary.withNeeds).toBe(3);
      expect(dietary.groups.map((g: Body) => [g.diet, g.count])).toEqual([
        ['vegetarian', 2],
        ['halal', 1],
        ['other', 1],
      ]);
      expect(dietary.groups[1].people[0]).toMatchObject({
        name: 'Chidi Okafor',
        partyName: 'Okafor family',
        note: 'No pork, no sesame',
      });
      // Zainab's vegan reply waits for approval.
      expect(JSON.stringify(dietary)).not.toContain('Zainab');
    });

    it('counts repeat songs, keeps typed ones apart, and lists notes and headcounts', async () => {
      await seedStatuses();
      const songs = (await get('/lists/songs')) as Body[];
      expect(
        songs.map((s) => [s.title ?? s.rawText, s.count, s.asTyped]),
      ).toEqual([
        ['Essence', 2, false],
        ['Our first dance song', 1, true],
      ]);
      expect(songs[0].requestedBy.map((r: Body) => r.partyName).sort()).toEqual(
        ['Nwosu', 'Okafor family'],
      );

      const messages = (await get('/lists/messages')) as Body[];
      expect(messages.map((m) => [m.partyName, m.response, m.message])).toEqual(
        [
          ['Bello', 'declined', 'Sorry!'],
          ['Okafor family', 'attending', 'So happy for you!'],
        ],
      );

      const headcount = (await get('/lists/headcount')) as Body[];
      expect(headcount).toEqual([
        {
          invitationId: trad,
          adults: 4,
          children: 1,
          total: 5,
          bySide: { bride: 3, groom: 0, both: 2 },
        },
        {
          invitationId: white,
          adults: 1,
          children: 0,
          total: 1,
          bySide: { bride: 1, groom: 0, both: 0 },
        },
      ]);
    });
  });

  describe('export', () => {
    const exportCsv = (query: string, as = owner) =>
      ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}/export?${query}`)
        .set(as.auth)
        .buffer(true)
        .parse((res, done) => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', (chunk: string) => (text += chunk));
          res.on('end', () => done(null, text));
        });

    const rows = (csv: string) => csv.replace(/^﻿/, '').trim().split('\r\n');

    it('streams the full list with contacts, and logs who exported what', async () => {
      await seedStatuses();
      const res = await exportCsv('preset=full').expect(200);
      expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(res.headers['content-disposition']).toMatch(
        /^attachment; filename="tolu-marco-full-\d{4}-\d{2}-\d{2}\.csv"$/,
      );
      const text = res.body as string;
      expect(text.startsWith('﻿')).toBe(true);

      const [header, ...lines] = rows(text);
      expect(header).toBe(
        'Party,Main guest,Other guests,Phone,Email,Side,Plus-ones,Added by,Traditional: status,Traditional: coming,White wedding: status,White wedding: coming,Dietary needs,Song requests,Notes',
      );
      expect(lines).toHaveLength(8);
      const okafor = lines.find((l) => l.startsWith('Okafor family')) as string;
      expect(okafor).toContain('Amara Okafor,"Chidi Okafor, Ada Okafor"');
      expect(okafor).toContain('Attending,3,Attending,1');
      expect(okafor).toContain('Chidi Okafor: Halal, No pork, no sesame');
      expect(lines.find((l) => l.startsWith('Zainab Ali'))).toContain(
        '+2348039998888',
      );

      const audit = await ctx.db.auditLog.findFirstOrThrow({
        where: { weddingId },
      });
      expect(audit).toMatchObject({
        actorUserId: owner.userId,
        action: 'export',
      });
      expect(audit.meta).toMatchObject({
        preset: 'full',
        rows: 'party',
        count: 8,
        contacts: true,
      });
    });

    it('exports what is on screen, ticked parties, or one row per person', async () => {
      const { coming, declined } = await seedStatuses();
      const view = rows(
        (
          await exportCsv(
            `preset=view&invitation=${trad}&status=declined&search=bello`,
          ).expect(200)
        ).body as string,
      );
      expect(view).toHaveLength(2);
      expect(view[0]).toContain('Traditional: status');
      expect(view[0]).not.toContain('White wedding');
      const audit = await ctx.db.auditLog.findFirstOrThrow({
        where: { weddingId },
      });
      expect(audit.meta).toMatchObject({ filters: ['status', 'search'] });
      expect(JSON.stringify(audit.meta)).not.toContain('bello'); // a search can hold a name

      const selected = rows(
        (
          await exportCsv(
            `preset=selected&partyIds=${coming.party.id},${declined.party.id}`,
          ).expect(200)
        ).body as string,
      );
      expect(selected.slice(1).map((l) => l.split(',')[0])).toEqual([
        'Bello',
        'Okafor family',
      ]);
      await exportCsv('preset=selected').expect(422);

      const people = rows(
        (await exportCsv('preset=full&rows=person').expect(200)).body as string,
      );
      expect(people[0]).toBe(
        'Name,Adult or child,Party,Phone,Email,Side,Dietary needs,Dietary note,Traditional: coming,White wedding: coming',
      );
      expect(people.find((l) => l.startsWith('Ada Okafor'))).toBe(
        'Ada Okafor,Child,Okafor family,,,bride,,,Yes,No',
      );
    });

    it('gives suppliers what they need and no contact details', async () => {
      await seedStatuses();
      const caterer = rows(
        (await exportCsv(`preset=caterer&invitation=${trad}`).expect(200))
          .body as string,
      );
      expect(caterer[0]).toBe(
        'Event,Name,Adult or child,Party,Dietary needs,Dietary note',
      );
      expect(caterer).toContain(
        'Traditional,Chidi Okafor,Adult,Okafor family,Halal,"No pork, no sesame"',
      );
      expect(caterer).toHaveLength(6);

      const dj = rows(
        (await exportCsv('preset=dj').expect(200)).body as string,
      );
      expect(dj).toEqual([
        'Song,Artist,As typed,Requests,Requested by',
        expect.stringMatching(/^Essence,Wizkid,No,2,/),
        'Our first dance song,,Yes,1,Danjuma',
      ]);

      const door = rows(
        (await exportCsv(`preset=door&invitation=${trad}`).expect(200))
          .body as string,
      );
      expect(door).toContain(
        'Traditional,Okafor family,3,"Amara Okafor, Chidi Okafor, Ada Okafor"',
      );

      const headcount = rows(
        (await exportCsv('preset=headcount').expect(200)).body as string,
      );
      expect(headcount).toEqual([
        "Event,Adults,Children,Total,Bride's side,Groom's side,Both sides",
        'Traditional,4,1,5,3,0,2',
        'White wedding,1,0,1,1,0,0',
      ]);
      for (const csv of [caterer, dj, door, headcount])
        expect(csv.join()).not.toContain('+234');

      const audits = await ctx.db.auditLog.findMany({ where: { weddingId } });
      expect(audits.map((a) => (a.meta as Body).contacts)).toEqual([
        false,
        false,
        false,
        false,
      ]);
    });

    it('neutralises anything a spreadsheet would run as a formula', async () => {
      await addParty({
        name: '=HYPERLINK("http://evil.test","Click")',
        phone: '+2348031234567',
        members: [{ name: '@SUM(1+1)' }],
      });
      const [, line] = rows(
        (await exportCsv('preset=full').expect(200)).body as string,
      );
      expect(
        line.startsWith(`"'=HYPERLINK(""http://evil.test"",""Click"")"`),
      ).toBe(true);
      expect(line).toContain(",'@SUM(1+1),");
      expect(line).toContain(',+2348031234567,'); // phone numbers stay as they are
    });
  });

  describe('duplicates', () => {
    it('lists flagged pairs, and "keep both" stops them being flagged again', async () => {
      const first = await addParty({
        name: 'Amara Okafor',
        phone: '+2348031234567',
        members: [{ name: 'Amara Okafor' }],
      });
      const second = await addParty({
        name: 'Mrs Okafor',
        phone: '+2348031234567',
        members: [{ name: 'Ngozi Okafor' }],
      });

      const pairs = (await get('/duplicates')) as Body[];
      expect(pairs).toHaveLength(1);
      expect(pairs[0]).toMatchObject({
        party: { id: second.party.id },
        duplicateOf: { id: first.party.id },
      });
      expect((await get('/summary')).needsAttention.duplicates).toBe(1);

      const kept = await ctx
        .http()
        .post(`/api/v1/parties/${second.party.id}/keep-both`)
        .set(owner.auth)
        .expect(200);
      expect(kept.body.data.possibleDuplicateOfId).toBeNull();
      expect(await get('/duplicates')).toEqual([]);

      // Changing the contact and back doesn't bring the flag back.
      for (const phone of [null, '+2348031234567']) {
        await ctx
          .http()
          .patch(`/api/v1/parties/${second.party.id}`)
          .set(owner.auth)
          .send({ phone })
          .expect(200);
      }
      expect(await get('/duplicates')).toEqual([]);
      await ctx
        .http()
        .post(`/api/v1/parties/${second.party.id}/keep-both`)
        .set(owner.auth)
        .expect(409);
    });

    it('merges into the kept party, keeping whichever record replied', async () => {
      const added = await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/invitations`)
        .set(owner.auth)
        .send({ kind: 'reception', date: '2027-06-13' })
        .expect(201);
      const reception = added.body.data.id as string;
      await publish(reception);
      const kept = await addParty({
        name: 'Okafor family',
        phone: '+2348031234567',
        allowance: 1,
        invitationIds: [trad, white, reception],
        members: [{ name: 'Amara Okafor' }],
      });
      const dupe = await addParty({
        name: 'Amara O.',
        email: 'amara@example.com',
        allowance: 1,
        invitationIds: [trad, white, reception],
        members: [{ name: 'Amara Okafor' }, { name: 'Chidi Okafor' }],
      });
      // The trad: only the duplicate replied, so its reply survives.
      await reply({
        token: dupe.tokenFor(trad),
        response: 'attending',
        members: [{ name: 'Amara Okafor' }, { name: 'Chidi Okafor' }],
      });
      // The white: both replied; the duplicate's is older, so the kept one's survives.
      await reply({
        token: dupe.tokenFor(white),
        response: 'declined',
        members: [{ name: 'Amara Okafor' }],
      });
      await reply({
        token: kept.tokenFor(white),
        response: 'attending',
        members: [{ name: 'Amara Okafor' }],
      });
      // The reception: both replied; the duplicate's is newer, so it survives.
      await reply({
        token: kept.tokenFor(reception),
        response: 'attending',
        members: [{ name: 'Amara Okafor' }],
      });
      await reply({
        token: dupe.tokenFor(reception),
        response: 'declined',
        members: [{ name: 'Amara Okafor' }],
      });

      const merged = await ctx
        .http()
        .post(`/api/v1/parties/${dupe.party.id}/merge`)
        .set(owner.auth)
        .send({ intoId: kept.party.id })
        .expect(200);
      const party = merged.body.data as Body;
      expect(party).toMatchObject({
        id: kept.party.id,
        phone: '+2348031234567',
        email: 'amara@example.com',
        allowance: 1,
      });
      expect(party.members.map((m: Body) => m.name)).toEqual([
        'Amara Okafor',
        'Chidi Okafor',
      ]); // Amara once
      const record = (id: string) =>
        (party.invitations as Body[]).find(
          (r) => r.invitationId === id,
        ) as Body;
      expect(record(trad)).toMatchObject({
        status: 'attending',
        attendingCount: 2,
        token: dupe.tokenFor(trad),
      });
      expect(record(white)).toMatchObject({
        status: 'attending',
        attendingCount: 1,
        token: kept.tokenFor(white),
      });
      expect(record(reception)).toMatchObject({
        status: 'declined',
        attendingCount: 0,
        token: dupe.tokenFor(reception),
      });
      expect(new Set(record(trad).attendeeIds)).toEqual(
        new Set(party.members.map((m: Body) => m.id)),
      );

      // The losing links stop working; the merged-away party is gone and stays gone.
      const page = (path: string) =>
        ctx.http().get(path).set('user-agent', BROWSER);
      await page(`/i/tolu-marco/p/${kept.tokenFor(trad)}`).expect(404);
      await page(`/i/tolu-marco/p/${dupe.tokenFor(white)}`).expect(404);
      await page(`/i/tolu-marco/p/${kept.tokenFor(reception)}`).expect(404);
      await page(`/i/tolu-marco/p/${dupe.tokenFor(trad)}`).expect(200);
      await ctx
        .http()
        .get(`/api/v1/parties/${dupe.party.id}`)
        .set(owner.auth)
        .expect(404);
      const restore = await ctx
        .http()
        .post(`/api/v1/parties/${dupe.party.id}/restore`)
        .set(owner.auth)
        .expect(409);
      expect(restore.body.code).toBe('MERGED');

      // History moved across, with a note of the merge.
      const activity = await ctx.db.activity.findMany({
        where: { partyId: kept.party.id },
      });
      expect(activity.filter((a) => a.kind === 'replied')).toHaveLength(5);
      expect(activity.find((a) => a.kind === 'merged')?.meta).toMatchObject({
        fromPartyId: dupe.party.id,
        fromName: 'Amara O.',
      });
      expect(
        await ctx.db.auditLog.count({ where: { action: 'parties_merged' } }),
      ).toBe(1);
    });

    it('lets the planner merge and keep both, but not a contributor', async () => {
      const planner = await signInWithPhone(ctx, PLANNER_PHONE);
      const contributor = await signInWithPhone(ctx, CONTRIBUTOR_PHONE);
      for (const [helper, role] of [
        [planner, 'planner'],
        [contributor, 'contributor'],
      ] as const) {
        await ctx.db.weddingMember.create({
          data: {
            weddingId,
            userId: helper.userId,
            role,
            joinedAt: new Date(),
          },
        });
      }
      const a = await addParty({
        name: 'A',
        phone: '+2348031234567',
        members: [{ name: 'A' }],
      });
      const b = await addParty({
        name: 'B',
        phone: '+2348031234567',
        members: [{ name: 'B' }],
      });
      const c = await addParty({
        name: 'C',
        phone: '+2348031234567',
        members: [{ name: 'C' }],
      });
      await ctx
        .http()
        .post(`/api/v1/parties/${b.party.id}/merge`)
        .set(contributor.auth)
        .send({ intoId: a.party.id })
        .expect(404);
      await ctx
        .http()
        .post(`/api/v1/parties/${b.party.id}/merge`)
        .set(owner.auth)
        .send({ intoId: b.party.id })
        .expect(400);
      await ctx
        .http()
        .post(`/api/v1/parties/${b.party.id}/merge`)
        .set(planner.auth)
        .send({ intoId: a.party.id })
        .expect(200);
      await ctx
        .http()
        .post(`/api/v1/parties/${c.party.id}/keep-both`)
        .set(planner.auth)
        .expect(200);
      // Bulk removal is still the couple's.
      await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/parties/bulk`)
        .set(planner.auth)
        .send({ action: 'remove', partyIds: [c.party.id] })
        .expect(403);
    });
  });

  describe('realtime', () => {
    let server: Server;
    let port: number;

    beforeEach(async () => {
      server = ctx.app.getHttpServer() as Server;
      await new Promise<void>((resolve) => server.listen(0, resolve));
      port = (server.address() as AddressInfo).port;
    });

    afterEach(() => {
      server.closeAllConnections();
    });

    const ticket = async () =>
      (
        await ctx
          .http()
          .post(`/api/v1/weddings/${weddingId}/realtime-ticket`)
          .set(owner.auth)
          .expect(200)
      ).body.data.ticket as string;

    /** Opens the stream and collects events until `until` returns true. */
    function listen(path: string) {
      return new Promise<{
        res: IncomingMessage;
        events: () => Body[];
        close: () => void;
      }>((resolve, reject) => {
        const req = httpRequest(
          { port, path, headers: { accept: 'text/event-stream' } },
          (res) => {
            let buffer = '';
            const events: Body[] = [];
            res.setEncoding('utf8');
            res.on('data', (chunk: string) => {
              buffer += chunk;
              for (
                let end = buffer.indexOf('\n\n');
                end >= 0;
                end = buffer.indexOf('\n\n')
              ) {
                const block = buffer.slice(0, end);
                buffer = buffer.slice(end + 2);
                const type = /^event: (.*)$/m.exec(block)?.[1];
                const data = /^data: (.*)$/m.exec(block)?.[1];
                if (type && data)
                  events.push({ type, data: JSON.parse(data) as Body });
              }
            });
            resolve({ res, events: () => events, close: () => req.destroy() });
          },
        );
        req.on('error', reject);
        req.end();
      });
    }

    const waitFor = async (check: () => boolean) => {
      for (let i = 0; i < 50 && !check(); i++)
        await new Promise((r) => setTimeout(r, 50));
      expect(check()).toBe(true);
    };

    it('streams replies to the dashboard, ids and counts only', async () => {
      const { party, tokenFor } = await addParty({
        name: 'Okafor',
        allowance: 1,
        members: [{ name: 'Amara Okafor' }],
      });
      const stream = await listen(
        `/api/v1/weddings/${weddingId}/realtime?ticket=${await ticket()}`,
      );
      expect(stream.res.statusCode).toBe(200);
      expect(stream.res.headers['content-type']).toContain('text/event-stream');
      await new Promise((r) => setTimeout(r, 100)); // let the subscription start

      await reply({
        token: tokenFor(trad),
        response: 'attending',
        members: [{ name: 'Amara Okafor' }, { name: 'Chidi' }],
      });
      await waitFor(() =>
        stream.events().some((e) => e.type === 'rsvp.updated'),
      );
      const event = stream
        .events()
        .find((e) => e.type === 'rsvp.updated') as Body;
      expect(event.data).toEqual({
        type: 'rsvp.updated',
        partyId: party.id,
        invitationId: trad,
        response: 'attending',
        attending: 2,
      });
      expect(JSON.stringify(stream.events())).not.toContain('Amara');
      stream.close();
    });

    it('needs a fresh ticket for each connection, for that wedding', async () => {
      const one = await ticket();
      const first = await listen(
        `/api/v1/weddings/${weddingId}/realtime?ticket=${one}`,
      );
      expect(first.res.statusCode).toBe(200);
      first.close();
      const reused = await listen(
        `/api/v1/weddings/${weddingId}/realtime?ticket=${one}`,
      );
      expect(reused.res.statusCode).toBe(401);
      reused.close();
      const other = await listen(
        `/api/v1/weddings/${randomUUID()}/realtime?ticket=${await ticket()}`,
      );
      expect(other.res.statusCode).toBe(401);
      other.close();
      const none = await listen(`/api/v1/weddings/${weddingId}/realtime`);
      expect(none.res.statusCode).toBe(401);
      none.close();
      await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/realtime-ticket`)
        .expect(401);
    });
  });

  describe('at scale', () => {
    it('keeps the dashboard quick with 1,500 parties', async () => {
      const rows = Array.from({ length: 1500 }, (_, i) => ({
        name: `Guest number ${i}`,
        phone: `+23480${String(30000000 + i)}`,
        plusOnes: i % 3,
      }));
      await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/parties/import`)
        .set(owner.auth)
        .send({
          importId: randomUUID(),
          rows,
          defaults: { invitationIds: [trad, white] },
        })
        .expect(201);
      // A third have replied.
      await ctx.db.$executeRaw`
        UPDATE party_invitations SET response = 'attending', replied_at = now(), sent_at = now()
        WHERE invitation_id = ${trad}::uuid AND random() < 0.33`;
      // What autovacuum does shortly after a big import. Before it runs, the
      // summary takes about half a second on a freshly loaded table.
      await ctx.db.$executeRaw`ANALYZE`;

      const timings: Record<string, number> = {};
      const time = async (label: string, path: string) => {
        const start = performance.now();
        await ctx.http().get(path).set(owner.auth).expect(200);
        timings[label] = Math.round(performance.now() - start);
      };
      const base = `/api/v1/weddings/${weddingId}`;
      await time('list', `${base}/parties`);
      await time('list, search', `${base}/parties?search=number%2014`);
      await time(
        'list, status',
        `${base}/parties?invitation=${trad}&status=attending`,
      );
      await time('summary', `${base}/summary`);
      await time('dietary', `${base}/lists/dietary`);
      await time('headcount', `${base}/lists/headcount`);
      await time('export, full', `${base}/export?preset=full`);
      process.stderr.write(`1,500 parties (ms): ${JSON.stringify(timings)}\n`);
      // Generous bounds: this catches a missing index or an N+1, not a slow laptop.
      for (const [label, ms] of Object.entries(timings))
        expect(ms, label).toBeLessThan(3000);
    });
  });
});
