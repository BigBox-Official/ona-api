import { EmailService } from '../src/shared/email/email.service';
import { ItunesCatalogue } from '../src/domains/guest/songs/providers/itunes.catalogue';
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

const BROWSER =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
const WHATSAPP = 'WhatsApp/2.23.20.0 A';

type Body = Record<string, any>;

describe('Guest side (e2e)', () => {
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
    await publishWith(trad);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await ctx.app.close();
  });

  const content = (draft: Body): Body => ({
    ...draft,
    where: {
      shown: true,
      venue: 'The Ọ̀rẹ́ Gardens',
      address: '14 Bourdillon Road, Ikoyi',
      startTime: '16:00',
      notes: 'Valet parking at the north gate',
      showMaps: true,
    },
    day: {
      shown: true,
      items: [
        { time: '16:00', title: 'Ceremony' },
        { time: '15:30', title: 'Guests arrive', note: 'Zobo and chapman' },
      ],
    },
    dress: {
      shown: true,
      code: 'Garden formal',
      palette: 'terracotta-sage',
      custom: [],
    },
    asoebi: { shown: false, fabric: 'Burnt clay damask' },
    // Switched on but empty: guests don't see it.
    stay: { shown: true, places: [] },
    gifts: {
      shown: true,
      ideas: [{ name: 'Dutch oven', icon: 'pot', note: 'For jollof' }],
      accounts: [
        {
          currency: 'NGN',
          bank: 'GTBank',
          accountNumber: '0123456789',
          accountName: 'Tolu & Marco',
        },
      ],
    },
    faq: {
      shown: true,
      items: [
        { question: 'Is there parking?', answer: 'Yes, at the north gate.' },
      ],
    },
    rsvp: { ...draft.rsvp, replyBy: '2027-05-01', defaultPlusOnes: 1 },
  });

  async function publishWith(
    invitationId: string,
    edit: (c: Body) => Body = (c) => c,
  ) {
    const draft = await ctx
      .http()
      .get(`/api/v1/invitations/${invitationId}/draft`)
      .set(owner.auth)
      .expect(200);
    await ctx
      .http()
      .put(`/api/v1/invitations/${invitationId}/draft`)
      .set(owner.auth)
      .send(edit(content(draft.body.data.content)))
      .expect(200);
    await ctx
      .http()
      .post(`/api/v1/invitations/${invitationId}/publish`)
      .set(owner.auth)
      .expect(200);
  }

  /** Changes what guests see without going through publish, for edge cases. */
  async function editPublished(
    invitationId: string,
    edit: (snapshot: Body) => void,
  ) {
    const invitation = await ctx.db.invitation.findUniqueOrThrow({
      where: { id: invitationId },
    });
    const version = await ctx.db.invitationVersion.findUniqueOrThrow({
      where: { id: invitation.publishedVersionId as string },
    });
    const snapshot = structuredClone(version.content) as Body;
    edit(snapshot);
    await ctx.db.invitationVersion.update({
      where: { id: version.id },
      data: { content: snapshot },
    });
  }

  const addParty = async (body: Body = {}) => {
    const res = await ctx
      .http()
      .post(`/api/v1/weddings/${weddingId}/parties`)
      .set(owner.auth)
      .send({
        name: 'Mr & Mrs Okafor',
        members: [{ name: 'Amara Okafor' }, { name: 'Chidi Okafor' }],
        allowance: 2,
        invitationIds: [trad],
        ...body,
      })
      .expect(201);
    const party = res.body.data as Body;
    return { party, token: party.invitations[0].token as string };
  };

  const getParty = async (id: string) =>
    (await ctx.http().get(`/api/v1/parties/${id}`).set(owner.auth).expect(200))
      .body.data as Body;

  const page = (path: string, headers: Record<string, string> = {}) =>
    ctx
      .http()
      .get(path)
      .set({ 'user-agent': BROWSER, ...headers });

  /** The JSON the page hands its script. */
  const pageData = (html: string): Body => {
    const match =
      /<script type="application\/json" id="ona-data">(.*?)<\/script>/s.exec(
        html,
      );
    if (!match) throw new Error('No page data');
    return JSON.parse(match[1]) as Body;
  };

  const rsvp = (body: Body, headers: Record<string, string> = {}) =>
    ctx
      .http()
      .post('/api/v1/public/rsvp')
      .set({ 'user-agent': BROWSER, ...headers })
      .send(body);

  const beacon = (body: Body, headers: Record<string, string> = {}) =>
    ctx
      .http()
      .post('/api/v1/public/opened')
      .set({ 'user-agent': BROWSER, ...headers })
      .send({ deviceId: 'device-aaaaaaaa', ...body });

  const openLinks = async (invitationId = trad) =>
    (
      await ctx
        .http()
        .get(`/api/v1/invitations/${invitationId}/open-links`)
        .set(owner.auth)
        .expect(200)
    ).body.data as Body[];

  const defaultCode = async () => (await openLinks())[0].code as string;

  const addMember = async (role: 'planner' | 'contributor', phone: string) => {
    const helper = await signInWithPhone(ctx, phone);
    await ctx.db.weddingMember.create({
      data: { weddingId, userId: helper.userId, role, joinedAt: new Date() },
    });
    return helper;
  };

  describe('invite pages', () => {
    it('renders a personal link for the guest, with preview tags and strict headers', async () => {
      const { token, party } = await addParty();
      const res = await page(`/api/i/tolu-marco/p/${token}`).expect(200);

      expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(res.headers['referrer-policy']).toBe('no-referrer');
      expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
      const csp = res.headers['content-security-policy'] as string;
      expect(csp).toContain("script-src 'self'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("connect-src 'self'");

      expect(res.text).toContain(
        '<title>Tolu &amp; Marco · You&#39;re invited</title>',
      );
      expect(res.text).toContain(
        'content="For Mr &amp; Mrs Okafor · Friday, 11 June 2027 · The Ọ̀rẹ́ Gardens"',
      );
      expect(res.text).toContain('Reserved for <b>Mr &amp; Mrs Okafor</b>');
      expect(res.text).toContain('+ up to 2 guests');
      expect(res.text).toContain('4:00 PM in Lagos (WAT)');
      expect(res.text).toMatch(
        /<script type="module" src="\/api\/assets\/invite\/main-[\w-]+\.js">/,
      );

      const data = pageData(res.text);
      expect(data).toMatchObject({
        mode: 'personal',
        token,
        couple: 'Tolu & Marco',
        allowance: 2,
        guestName: 'Amara Okafor',
        reply: null,
        members: [{ name: 'Amara Okafor' }, { name: 'Chidi Okafor' }],
      });
      expect(data.event.startsAt).toBe(Date.UTC(2027, 5, 11, 15, 0));

      // Rendering is never an open: only the page's script reports that.
      const record = (await getParty(party.id)).invitations[0];
      expect(record.firstOpenedAt).toBeNull();
      expect(record.status).toBe('not-sent');
    });

    it('shows only sections that are on and filled in, in order, and sorts the day by time', async () => {
      const { token } = await addParty();
      const html = (await page(`/api/i/tolu-marco/p/${token}`).expect(200))
        .text;

      expect(html).toContain('id="where-h"');
      expect(html).toContain('id="dress-h"');
      expect(html).toContain('Terracotta');
      expect(html).toContain('id="gifts-h"');
      expect(html).toContain('0123 456 789');
      expect(html).toContain('id="faq-h"');
      expect(html).not.toContain('id="aso-h"'); // off
      expect(html).not.toContain('id="stay-h"'); // on but empty
      const timeline =
        /<ol class="timeline">([\s\S]*?)<\/ol>/.exec(html)?.[1] ?? '';
      expect(timeline.indexOf('Guests arrive')).toBeGreaterThan(-1);
      expect(timeline.indexOf('Guests arrive')).toBeLessThan(
        timeline.indexOf('Ceremony'),
      );
      expect(html.indexOf('id="where-h"')).toBeLessThan(
        html.indexOf('id="faq-h"'),
      );
      expect(html.indexOf('id="faq-h"')).toBeLessThan(
        html.indexOf('id="rsvp-h"'),
      );
    });

    it('draws an icon it does not know as the gift icon', async () => {
      const { token } = await addParty();
      await editPublished(trad, (snapshot) => {
        snapshot.content.gifts.ideas = [
          { name: 'Telescope', icon: 'telescope' },
        ];
      });
      const html = (await page(`/api/i/tolu-marco/p/${token}`).expect(200))
        .text;
      const tile =
        /<span class="idea-ico"[^>]*>([\s\S]*?)<\/span>/.exec(html)?.[1] ?? '';
      expect(tile).toContain('M4 11h16v9H4z'); // the gift box
    });

    it('answers every dead link with the same page, whatever the reason', async () => {
      const { token, party } = await addParty({ invitationIds: [trad, white] });
      const whiteToken = (party.invitations as Body[]).find(
        (r) => r.invitationId === white,
      )?.token;

      const dead = [
        '/api/i/tolu-marco/p/AAAAAAAAAAAAAAAAAAAAAAAA', // no such token
        `/api/i/someone-else/p/${token}`, // not this wedding's link name
        `/api/i/tolu-marco/p/${whiteToken}`, // not published yet
        '/api/i/tolu-marco/white', // not published yet
        '/api/i/tolu-marco/nope',
        '/api/i/nobody/trad',
        '/api/r/AAAAAAAAAAAAAAAAAAAAAAAA',
      ];
      // Another wedding's link name with this wedding's token.
      const other = await ctx
        .http()
        .post('/api/v1/weddings')
        .set(owner.auth)
        .send({
          nameA: 'Ada',
          nameB: 'Ben',
          timezone: 'Africa/Lagos',
          events: [{ kind: 'civil', noDateYet: true }],
        })
        .expect(201);
      dead.push(`/api/i/${other.body.data.slug}/p/${token}`);

      const bodies = new Set<string>();
      for (const path of dead) {
        const res = await page(path).expect(404);
        expect(res.headers['cache-control']).toBe('no-store');
        bodies.add(res.text);
      }
      expect(bodies.size).toBe(1);
      expect([...bodies][0]).toContain('This link isn&#39;t working');

      // A removed party's link stops working; restoring brings it back.
      await page(`/api/i/tolu-marco/p/${token}`).expect(200);
      await ctx
        .http()
        .delete(`/api/v1/parties/${party.id}`)
        .set(owner.auth)
        .expect(204);
      await page(`/api/i/tolu-marco/p/${token}`).expect(404);
      await ctx
        .http()
        .post(`/api/v1/parties/${party.id}/restore`)
        .set(owner.auth)
        .expect(200);
      await page(`/api/i/tolu-marco/p/${token}`).expect(200);
    });

    it('keeps links working after the link name changes, by redirecting', async () => {
      const { token } = await addParty();
      await ctx
        .http()
        .patch(`/api/v1/weddings/${weddingId}`)
        .set(owner.auth)
        .send({ slug: 'tolu-and-marco' })
        .expect(200);

      const personal = await page(`/api/i/tolu-marco/p/${token}`).expect(301);
      expect(personal.headers.location).toBe(
        `/api/i/tolu-and-marco/p/${token}`,
      );
      const open = await page('/api/i/tolu-marco/trad?l=abc').expect(301);
      expect(open.headers.location).toBe('/api/i/tolu-and-marco/trad?l=abc');
      await page(`/api/i/tolu-and-marco/p/${token}`).expect(200);
    });

    it('renders the open link, and specific links with their own plus-ones', async () => {
      const bare = await page('/api/i/tolu-marco/trad').expect(200);
      expect(bare.headers['cache-control']).toBe('public, max-age=60');
      expect(bare.text).toContain("<b>You're invited</b>");
      expect(bare.text).toContain('You may bring 1 guest');
      const data = pageData(bare.text);
      expect(data).toMatchObject({
        mode: 'open',
        allowance: 1,
        guestName: null,
      });
      expect(data.token).toBeUndefined();

      // The main link is made once, however many times the page loads.
      await page('/api/i/tolu-marco/trad').expect(200);
      expect(await ctx.db.openLink.count()).toBe(1);
      expect(data.openLinkCode).toBe(await defaultCode());

      const created = await ctx
        .http()
        .post(`/api/v1/invitations/${trad}/open-links`)
        .set(owner.auth)
        .send({ label: 'Church group', plusOnes: 0 })
        .expect(201);
      const group = await page(
        `/api/i/tolu-marco/trad?l=${created.body.data.code}`,
      ).expect(200);
      expect(group.text).toContain('This invitation is for you only');
      expect(pageData(group.text).openLinkCode).toBe(created.body.data.code);

      // A code only works on its own invitation.
      await publishWith(white);
      await page(`/api/i/tolu-marco/white?l=${created.body.data.code}`).expect(
        404,
      );

      // A paused link still shows the invitation, without the form.
      await ctx
        .http()
        .patch(`/api/v1/open-links/${created.body.data.id}`)
        .set(owner.auth)
        .send({ accepting: false })
        .expect(200);
      const paused = await page(
        `/api/i/tolu-marco/trad?l=${created.body.data.code}`,
      ).expect(200);
      expect(paused.text).toContain('Replies are closed');
      expect(paused.text).not.toContain('id="rsvp-form"');
    });

    it('previews a draft for the builder, never cached and framable only by the app', async () => {
      const issued = await ctx
        .http()
        .post(`/api/v1/invitations/${white}/preview-token`)
        .set(owner.auth)
        .expect(201);
      const token = issued.body.data.token as string;

      const res = await page(`/api/preview/${white}?t=${token}`).expect(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['content-security-policy']).toContain(
        'frame-ancestors http://localhost:4200',
      );
      expect(res.text).toContain('Preview · Replies are off');
      expect(pageData(res.text).mode).toBe('preview');

      await page(`/api/preview/${trad}?t=${token}`).expect(404); // issued for another invitation
      await page(`/api/preview/${white}?t=nonsense`).expect(404);
      await page(`/api/preview/${white}`).expect(404);
    });

    it('serves the hashed bundle for a year, and nothing else', async () => {
      const html = (await page('/api/i/tolu-marco/trad').expect(200)).text;
      const src = /src="(\/api\/assets\/invite\/[^"]+)"/.exec(
        html,
      )?.[1] as string;
      const res = await ctx.http().get(src).expect(200);
      expect(res.headers['content-type']).toBe(
        'text/javascript; charset=utf-8',
      );
      expect(res.headers['cache-control']).toBe(
        'public, max-age=31536000, immutable',
      );
      await ctx
        .http()
        .get('/api/assets/invite/..%2F..%2Fpackage.json')
        .expect(404);
      await ctx.http().get('/api/assets/invite/.vite').expect(404);
    });

    it('never gives an event a link name shorter than 3 characters', async () => {
      const res = await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/invitations`)
        .set(owner.auth)
        .send({ kind: 'other', name: 'Do', noDateYet: true })
        .expect(201);
      expect(res.body.data.slug).toBe('celebration');
    });
  });

  describe('pages as JSON', () => {
    const json = (path: string, headers: Record<string, string> = {}) =>
      ctx
        .http()
        .get(`/api/v1/public/pages${path}`)
        .set({ 'user-agent': BROWSER, ...headers });

    it('gives a separate front end the same page the server renders', async () => {
      const { token } = await addParty();
      const res = await json(`/personal/tolu-marco/${token}`).expect(200);
      const html = (await page(`/api/i/tolu-marco/p/${token}`).expect(200))
        .text;
      const { invitation, greeting, closedMessage, ...data } = res.body
        .data as Body;
      expect(data).toEqual(pageData(html));
      expect(greeting).toBe('Mr & Mrs Okafor');
      expect(closedMessage).toBeNull();
      expect(invitation).toMatchObject({
        nameA: 'Tolu',
        event: { kind: 'traditional', date: '2027-06-11' },
        content: { where: { venue: 'The Ọ̀rẹ́ Gardens' } },
      });

      await json('/personal/tolu-marco/AAAAAAAAAAAAAAAAAAAAAAAA').expect(404);
      await json('/edit/AAAAAAAAAAAAAAAAAAAAAAAA').expect(404);
      await json('/open/tolu-marco/white').expect(404); // not published

      await ctx
        .http()
        .patch(`/api/v1/weddings/${weddingId}`)
        .set(owner.auth)
        .send({ slug: 'tolu-and-marco' })
        .expect(200);
      const moved = await json(`/personal/tolu-marco/${token}`).expect(200);
      expect(moved.body.data).toEqual({ movedTo: 'tolu-and-marco' });
    });

    it('holds back a locked invitation’s content', async () => {
      await ctx
        .http()
        .patch(`/api/v1/invitations/${trad}`)
        .set(owner.auth)
        .send({ access: 'code' })
        .expect(200);
      const res = await json('/open/tolu-marco/trad').expect(200);
      expect(res.body.data).toMatchObject({ locked: true, invitationId: trad });
      expect(res.body.data.invitation).toEqual({
        nameA: 'Tolu',
        nameB: 'Marco',
        nameStyle: 'great_vibes',
        theme: 'woven',
        palette: 'clay',
      });
      expect(JSON.stringify(res.body)).not.toContain('Gardens');
    });
  });

  describe('opened', () => {
    it('logs the first open once, and keeps one "last opened" row after that', async () => {
      const { token, party } = await addParty();
      await ctx
        .http()
        .post(`/api/v1/parties/${party.id}/invitations/${trad}/sent`)
        .set(owner.auth)
        .expect(200);

      await beacon({ token }).expect(204);
      let record = (await getParty(party.id)).invitations[0];
      expect(record.status).toBe('opened');
      expect(record.firstOpenedAt).toEqual(record.lastOpenedAt);
      const first = record.firstOpenedAt as string;

      await beacon({ token }).expect(204);
      await beacon({ token }).expect(204);
      record = (await getParty(party.id)).invitations[0];
      expect(record.firstOpenedAt).toBe(first);
      expect(new Date(record.lastOpenedAt).getTime()).toBeGreaterThan(
        new Date(first).getTime(),
      );

      const kinds = await ctx.db.activity.findMany({
        where: { partyId: party.id, kind: { in: ['opened', 'last_opened'] } },
      });
      expect(kinds.map((a) => a.kind).sort()).toEqual([
        'last_opened',
        'opened',
      ]);
      expect(
        kinds.find((a) => a.kind === 'last_opened')?.at.toISOString(),
      ).toBe(record.lastOpenedAt);
    });

    it('ignores link-preview crawlers, signed-in hosts and unknown links, quietly', async () => {
      const { token, party } = await addParty();
      await beacon({ token }, { 'user-agent': WHATSAPP }).expect(204);
      await beacon(
        { token },
        { 'user-agent': 'facebookexternalhit/1.1' },
      ).expect(204);
      await beacon(
        { token },
        { authorization: owner.auth.Authorization },
      ).expect(204);
      await beacon({ token: 'AAAAAAAAAAAAAAAAAAAAAAAA' }).expect(204);
      expect(
        (await getParty(party.id)).invitations[0].firstOpenedAt,
      ).toBeNull();
    });

    it('counts open-link views once per device per day', async () => {
      const code = await defaultCode();
      await beacon({ openLinkCode: code, deviceId: 'device-one-1' }).expect(
        204,
      );
      await beacon({ openLinkCode: code, deviceId: 'device-one-1' }).expect(
        204,
      );
      await beacon({ openLinkCode: code, deviceId: 'device-two-2' }).expect(
        204,
      );
      await beacon(
        { openLinkCode: code, deviceId: 'device-three' },
        { 'user-agent': WHATSAPP },
      ).expect(204);
      expect((await openLinks())[0].viewCount).toBe(2);
    });
  });

  describe('replies on a personal link', () => {
    it('records who is coming, and the party shows as attending', async () => {
      const { token, party } = await addParty();
      const res = await rsvp({
        token,
        response: 'attending',
        members: [
          { name: 'Amara Okafor', diet: ['vegetarian'] },
          { name: 'Chidi Okafor' },
          {
            name: 'Ada Okafor',
            type: 'child',
            diet: ['other'],
            dietNote: 'No sesame',
          },
        ],
        song: {
          rawText: 'Essence — Wizkid',
          title: 'Essence',
          artist: 'Wizkid',
          provider: 'itunes',
          providerId: '1525',
        },
        message: 'Congratulations!',
      }).expect(200);

      expect(res.body.data).toMatchObject({
        response: 'attending',
        members: [
          { name: 'Amara Okafor', diet: ['vegetarian'] },
          { name: 'Chidi Okafor' },
          { name: 'Ada Okafor', type: 'child' },
        ],
        song: {
          title: 'Essence',
          artworkUrl: '/api/v1/songs/artwork/itunes/1525',
        },
        message: 'Congratulations!',
      });
      expect(res.body.data.contact).toBeUndefined();

      const after = await getParty(party.id);
      expect(after.members).toHaveLength(3);
      expect(after.members[0].id).toBe(party.members[0].id); // matched by position
      expect(after.invitations[0]).toMatchObject({
        status: 'attending',
        attendingCount: 3,
      });

      // The guest book reads the song back in its one known shape.
      expect(after.invitations[0].song).toEqual({
        rawText: 'Essence — Wizkid',
        title: 'Essence',
        artist: 'Wizkid',
        provider: 'itunes',
        providerId: '1525',
        artworkUrl: '/api/v1/songs/artwork/itunes/1525',
      });
      await ctx.db.partyInvitation.updateMany({
        where: { partyId: party.id },
        data: {
          song: {
            rawText: 'Essence',
            provider: 'spotify',
            extra: 'x',
            title: 7,
          },
        },
      });
      expect((await getParty(party.id)).invitations[0].song).toEqual({
        rawText: 'Essence',
      });

      // Search finds the newly named member.
      const found = await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}/parties`)
        .query({ search: 'ada' })
        .set(owner.auth)
        .expect(200);
      expect(found.body.data).toHaveLength(1);

      const replied = await ctx.db.activity.findFirstOrThrow({
        where: { partyId: party.id, kind: 'replied' },
      });
      expect(replied.actorMemberId).toBeNull();
      expect(replied.meta).toEqual({
        response: 'attending',
        attending: 3,
        changed: false,
      });
    });

    it('keeps the party within its plus-ones', async () => {
      const { token } = await addParty({
        allowance: 1,
        members: [{ name: 'Amara Okafor' }],
      });
      const res = await rsvp({
        token,
        response: 'attending',
        members: [{ name: 'Amara' }, { name: 'One' }, { name: 'Two' }],
      }).expect(422);
      expect(res.body).toMatchObject({
        field: 'members',
        message: 'You can bring 1 guest.',
      });
    });

    it('changes a reply from the same link, and shows it when the page is opened again', async () => {
      const { token, party } = await addParty();
      await rsvp({
        token,
        response: 'attending',
        members: [{ name: 'Amara Okafor' }, { name: 'Chidi Okafor' }],
      }).expect(200);
      await rsvp({
        token,
        response: 'declined',
        members: [{ name: 'Amara Okafor' }, { name: 'Ignored' }],
        message: 'So sorry',
      }).expect(200);

      const after = await getParty(party.id);
      expect(after.invitations[0]).toMatchObject({
        status: 'declined',
        attendingCount: 0,
        message: 'So sorry',
      });
      expect(after.members.map((m: Body) => m.name)).toEqual([
        'Amara Okafor',
        'Chidi Okafor',
      ]);
      const last = await ctx.db.activity.findFirstOrThrow({
        where: { partyId: party.id, kind: 'replied' },
        orderBy: { at: 'desc' },
      });
      expect(last.meta).toMatchObject({ response: 'declined', changed: true });

      const data = pageData(
        (await page(`/api/i/tolu-marco/p/${token}`).expect(200)).text,
      );
      expect(data.reply).toMatchObject({
        response: 'declined',
        message: 'So sorry',
        members: [{ name: 'Amara Okafor' }],
      });
    });

    it('needs exactly one link in a reply', async () => {
      const { token } = await addParty();
      const code = await defaultCode();
      await rsvp({ response: 'declined', members: [{ name: 'A' }] }).expect(
        422,
      );
      await rsvp({
        token,
        openLinkCode: code,
        response: 'declined',
        members: [{ name: 'A' }],
      }).expect(422);
      await rsvp({
        token: 'AAAAAAAAAAAAAAAAAAAAAAAA',
        response: 'declined',
        members: [{ name: 'A' }],
      }).expect(404);
    });
  });

  describe('replies on an open link', () => {
    it('makes a party of its own, flags a possible duplicate, and sends an edit link', async () => {
      const { party: host } = await addParty({ phone: GUEST_PHONE });
      const send = vi.spyOn(ctx.app.get(EmailService), 'send');
      const code = await defaultCode();

      const noContact = await rsvp({
        openLinkCode: code,
        response: 'attending',
        members: [{ name: 'Kemi Bello' }],
      }).expect(422);
      expect(noContact.body).toMatchObject({
        field: 'contact',
        message:
          'Add an email or phone number so Tolu & Marco can reach you if plans change.',
      });

      const res = await rsvp({
        openLinkCode: code,
        response: 'attending',
        members: [{ name: 'Kemi Bello' }, { name: 'Tunde Bello' }],
        contact: { phone: '+234 803 123 4567', email: 'Kemi@Example.com' },
      }).expect(200);
      expect(res.body.data).toMatchObject({
        response: 'attending',
        contact: { phone: GUEST_PHONE, email: 'kemi@example.com' },
        editLinkSentTo: ['phone', 'email'],
      });

      const message = ctx.messaging.editLinks.at(-1);
      expect(message).toMatchObject({
        phone: GUEST_PHONE,
        guestName: 'Kemi Bello',
        coupleNames: 'Tolu & Marco',
      });
      expect(message?.url).toMatch(
        /^http:\/\/localhost:3000\/api\/r\/[\w-]{24}$/,
      );
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'kemi@example.com',
          subject: 'Your reply to Tolu & Marco',
        }),
      );

      const guest = await ctx.db.party.findFirstOrThrow({
        where: { source: 'open_link' },
      });
      expect(guest).toMatchObject({
        name: 'Kemi Bello',
        allowance: 1,
        possibleDuplicateOfId: host.id,
      });
      const listed = await getParty(guest.id);
      expect(listed.invitations[0]).toMatchObject({
        status: 'attending',
        attendingCount: 2,
      });
      // The edit link is stored hashed, never as sent.
      const record = await ctx.db.partyInvitation.findFirstOrThrow({
        where: { partyId: guest.id },
      });
      expect(record.editTokenHash).not.toBe(
        ctx.messaging.lastEditToken(GUEST_PHONE),
      );
      expect(record.editTokenHash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('sends a fresh edit link instead of a second party when the same guest replies again', async () => {
      const code = await defaultCode();
      const first = {
        openLinkCode: code,
        response: 'attending',
        members: [{ name: 'Kemi Bello' }],
        contact: { phone: GUEST_PHONE },
      };
      await rsvp(first).expect(200);
      const oldToken = ctx.messaging.lastEditToken(GUEST_PHONE);

      // Someone with Kemi's number can't change her reply: the link goes to her.
      const again = await rsvp({
        ...first,
        response: 'declined',
        members: [{ name: 'Not Kemi' }],
      }).expect(409);
      expect(again.body).toMatchObject({
        code: 'ALREADY_REPLIED',
        message:
          "You've already replied with these details. We've sent you a link to change your reply.",
      });
      expect(await ctx.db.party.count({ where: { source: 'open_link' } })).toBe(
        1,
      );
      const record = await ctx.db.partyInvitation.findFirstOrThrow({
        where: { sourceOpenLinkId: { not: null } },
      });
      expect(record.response).toBe('attending');

      const newToken = ctx.messaging.lastEditToken(GUEST_PHONE);
      expect(newToken).not.toBe(oldToken);
      await page(`/api/r/${oldToken}`).expect(404);
      await page(`/api/r/${newToken}`).expect(200);

      // Re-sends are limited: every message is billed.
      await rsvp(first).expect(409);
      await rsvp(first).expect(409);
      const sent = ctx.messaging.editLinks.length;
      const limited = await rsvp(first).expect(409);
      expect(limited.body.message).toBe(
        "You've already replied with these details. Use the link we sent you to change your reply.",
      );
      expect(ctx.messaging.editLinks).toHaveLength(sent);
    });

    it('lets the guest change their reply from the edit link', async () => {
      const code = await defaultCode();
      await rsvp({
        openLinkCode: code,
        response: 'attending',
        members: [{ name: 'Kemi Bello' }],
        contact: { phone: GUEST_PHONE },
      }).expect(200);
      const editToken = ctx.messaging.lastEditToken(GUEST_PHONE);

      const html = (await page(`/api/r/${editToken}`).expect(200)).text;
      expect(html).not.toContain(editToken); // the token stays in the address bar only
      expect(pageData(html)).toMatchObject({
        mode: 'edit',
        reply: { response: 'attending', contact: { phone: GUEST_PHONE } },
      });

      const shown = await ctx
        .http()
        .get(`/api/v1/public/rsvp/${editToken}`)
        .expect(200);
      expect(shown.body.data).toMatchObject({
        response: 'attending',
        members: [{ name: 'Kemi Bello' }],
      });

      await rsvp({
        editToken,
        response: 'declined',
        members: [{ name: 'Kemi Bello' }],
        message: 'Something came up',
      }).expect(200);
      const record = await ctx.db.partyInvitation.findFirstOrThrow({
        where: { sourceOpenLinkId: { not: null } },
      });
      expect(record).toMatchObject({
        response: 'declined',
        message: 'Something came up',
      });
      expect(ctx.messaging.editLinks).toHaveLength(1); // no new link for an edit
    });

    it('follows the link settings: approval, party limit, pause and closing on the reply-by date', async () => {
      const created = await ctx
        .http()
        .post(`/api/v1/invitations/${trad}/open-links`)
        .set(owner.auth)
        .send({
          label: 'Office',
          partyLimit: 1,
          requiresApproval: true,
          closeOnReplyBy: true,
        })
        .expect(201);
      const { id, code } = created.body.data as Body;

      await rsvp({
        openLinkCode: code,
        response: 'attending',
        members: [{ name: 'Kemi' }],
        contact: { phone: GUEST_PHONE },
      }).expect(200);
      const guest = await ctx.db.party.findFirstOrThrow({
        where: { source: 'open_link' },
      });
      expect((await getParty(guest.id)).invitations[0].status).toBe(
        'needs-approval',
      );

      const full = await rsvp({
        openLinkCode: code,
        response: 'attending',
        members: [{ name: 'Bayo' }],
        contact: { phone: '+2348039998888' },
      }).expect(409);
      expect(full.body).toMatchObject({ code: 'LINK_FULL' });
      // A decline takes no seat.
      await rsvp({
        openLinkCode: code,
        response: 'declined',
        members: [{ name: 'Bayo' }],
      }).expect(200);

      const listed = (await openLinks()).find((link) => link.id === id);
      expect(listed).toMatchObject({
        replies: 1,
        pendingApprovals: 2,
        isDefault: false,
      });

      await editPublished(trad, (snapshot) => {
        snapshot.content.rsvp.replyBy = '2020-01-01';
      });
      const closed = await rsvp({
        openLinkCode: code,
        response: 'declined',
        members: [{ name: 'Late' }],
      }).expect(409);
      expect(closed.body).toMatchObject({ code: 'LINK_CLOSED' });

      const main = await defaultCode();
      await ctx
        .http()
        .patch(`/api/v1/open-links/${(await openLinks())[0].id}`)
        .set(owner.auth)
        .send({ accepting: false })
        .expect(200);
      await rsvp({
        openLinkCode: main,
        response: 'declined',
        members: [{ name: 'Late' }],
      }).expect(409);
    });

    it('needs the code first on an invitation with "Code to open"; personal links never do', async () => {
      const { token } = await addParty();
      const updated = await ctx
        .http()
        .patch(`/api/v1/invitations/${trad}`)
        .set(owner.auth)
        .send({ access: 'code' })
        .expect(200);
      const accessCode = updated.body.data.accessCode as string;
      const code = await defaultCode();

      const locked = await page('/api/i/tolu-marco/trad').expect(200);
      expect(locked.text).toContain('id="unlock-form"');
      expect(locked.text).not.toContain('The Ọ̀rẹ́ Gardens'); // no content until unlocked
      expect(pageData(locked.text)).toEqual({
        mode: 'open',
        api: '/api',
        invitationId: trad,
        locked: true,
      });
      await rsvp({
        openLinkCode: code,
        response: 'declined',
        members: [{ name: 'Kemi' }],
      }).expect(403);

      const wrong = await ctx
        .http()
        .post('/api/v1/public/unlock')
        .send({ invitationId: trad, code: 'WRONG-CODE-00' })
        .expect(422);
      expect(wrong.body).toMatchObject({ field: 'code' });

      const right = await ctx
        .http()
        .post('/api/v1/public/unlock')
        .send({
          invitationId: trad,
          code: accessCode.toLowerCase().replace(/-/g, ' '),
        })
        .expect(204);
      const cookie = (
        right.headers['set-cookie'] as unknown as string[]
      )[0].split(';')[0];
      expect(right.headers['set-cookie'][0]).toContain('HttpOnly');

      const open = await page('/api/i/tolu-marco/trad', { cookie }).expect(200);
      expect(open.text).toContain('The Ọ̀rẹ́ Gardens');
      await rsvp(
        {
          openLinkCode: code,
          response: 'declined',
          members: [{ name: 'Kemi' }],
        },
        { cookie },
      ).expect(200);

      // A forged cookie doesn't open it.
      await rsvp(
        {
          openLinkCode: code,
          response: 'declined',
          members: [{ name: 'Bayo' }],
        },
        { cookie: `ona_unlock_${trad}=forged` },
      ).expect(403);

      const personal = await page(`/api/i/tolu-marco/p/${token}`).expect(200);
      expect(personal.text).toContain('The Ọ̀rẹ́ Gardens');
    });

    it('limits wrong codes, so the code list cannot be walked', async () => {
      await ctx
        .http()
        .patch(`/api/v1/invitations/${trad}`)
        .set(owner.auth)
        .send({ access: 'code' })
        .expect(200);
      for (let i = 0; i < 10; i++) {
        await ctx
          .http()
          .post('/api/v1/public/unlock')
          .send({ invitationId: trad, code: `WRONG-${i}` })
          .expect(422);
      }
      const res = await ctx
        .http()
        .post('/api/v1/public/unlock')
        .send({ invitationId: trad, code: 'ANY' })
        .expect(429);
      expect(res.body.message).toBe(
        'Too many tries. Wait a few minutes, then try again.',
      );
    });
  });

  describe('song search', () => {
    beforeEach(() => {
      ctx.songs.songs = [
        {
          title: 'Halo',
          artist: 'Beyoncé',
          isrc: null,
          providerId: '296016893',
          artworkUrl: 'https://art.test/halo.jpg',
        },
        {
          title: 'Halo',
          artist: 'Beyoncé',
          isrc: null,
          providerId: '311092331',
          artworkUrl: 'https://art.test/halo-2.jpg',
        },
        {
          title: 'Essence',
          artist: 'Wizkid',
          isrc: null,
          providerId: '1525',
          artworkUrl: null,
        },
      ];
    });

    const search = (term: string) =>
      ctx
        .http()
        .get('/api/v1/songs/search')
        .query({ search: term })
        .set('user-agent', BROWSER);

    it('finds songs ignoring accents, once per song, with artwork from our API', async () => {
      const res = await search('beyonce halo').expect(200);
      expect(res.body.data).toEqual([
        {
          title: 'Halo',
          artist: 'Beyoncé',
          artworkUrl: '/api/v1/songs/artwork/itunes/296016893',
          isrc: null,
          provider: 'itunes',
          providerId: '296016893',
        },
      ]);

      // Cached: the same search however it's typed doesn't ask the provider again.
      await search('  Beyoncé   HALO ').expect(200);
      expect(ctx.songs.searches).toEqual(['beyonce halo']);
    });

    it('answers with no matches when the provider fails, so the guest can send it as typed', async () => {
      ctx.songs.failNext = true;
      const res = await search('essence').expect(200);
      expect(res.body.data).toEqual([]);
      // Failures aren't cached.
      expect((await search('essence').expect(200)).body.data).toHaveLength(1);
    });

    it('serves artwork from its cache, and only from the provider', async () => {
      await search('halo').expect(200);
      const image = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
      const fetch = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(
          new Response(image, { headers: { 'content-type': 'image/jpeg' } }),
        );

      const res = await ctx
        .http()
        .get('/api/v1/songs/artwork/itunes/296016893')
        .expect(200);
      expect(res.headers['content-type']).toBe('image/jpeg');
      expect(res.headers['cache-control']).toBe(
        'public, max-age=604800, immutable',
      );
      expect(Buffer.compare(res.body as Buffer, image)).toBe(0);
      await ctx
        .http()
        .get('/api/v1/songs/artwork/itunes/296016893')
        .expect(200);
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(fetch.mock.calls[0][0]).toBe('https://art.test/halo.jpg');

      ctx.songs.songs.push({
        title: 'X',
        artist: 'Y',
        isrc: null,
        providerId: '999',
        artworkUrl: 'https://evil.test/x.jpg',
      });
      await ctx.http().get('/api/v1/songs/artwork/itunes/999').expect(404);
      await ctx.http().get('/api/v1/songs/artwork/spotify/1').expect(404);
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('reads songs from the iTunes Search API', async () => {
      const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        Response.json({
          resultCount: 2,
          results: [
            {
              wrapperType: 'track',
              kind: 'song',
              trackId: 296016893,
              trackName: 'Halo',
              artistName: 'Beyoncé',
              artworkUrl100: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg',
            },
            {
              wrapperType: 'track',
              kind: 'music-video',
              trackId: 1,
              trackName: 'Halo (Video)',
              artistName: 'Beyoncé',
            },
          ],
        }),
      );
      const catalogue = new ItunesCatalogue();
      expect(await catalogue.search('halo', 5)).toEqual([
        {
          title: 'Halo',
          artist: 'Beyoncé',
          isrc: null,
          providerId: '296016893',
          artworkUrl: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg',
        },
      ]);
      const url = new URL(fetch.mock.calls[0][0] as string);
      expect(url.origin + url.pathname).toBe('https://itunes.apple.com/search');
      expect(url.searchParams.get('term')).toBe('halo');
      expect(catalogue.isArtworkUrl('https://is1-ssl.mzstatic.com/a.jpg')).toBe(
        true,
      );
      expect(
        catalogue.isArtworkUrl('https://mzstatic.com.evil.test/a.jpg'),
      ).toBe(false);
      expect(catalogue.isArtworkUrl('http://is1.mzstatic.com/a.jpg')).toBe(
        false,
      );
    });
  });

  describe('open links (hosts)', () => {
    it('lists the main link first, and adds, changes and deletes the others', async () => {
      const [main] = await openLinks();
      expect(main).toMatchObject({
        isDefault: true,
        label: 'Invitation link',
        url: 'http://localhost:3000/api/i/tolu-marco/trad',
        plusOnes: null,
        accepting: true,
      });

      const created = await ctx
        .http()
        .post(`/api/v1/invitations/${trad}/open-links`)
        .set(owner.auth)
        .send({ label: 'Church WhatsApp group', plusOnes: 2 })
        .expect(201);
      expect(created.body.data.url).toBe(
        `http://localhost:3000/api/i/tolu-marco/trad?l=${created.body.data.code}`,
      );
      expect(created.body.data.code).toMatch(/^[\w-]{24}$/);

      const changed = await ctx
        .http()
        .patch(`/api/v1/open-links/${created.body.data.id}`)
        .set(owner.auth)
        .send({ label: 'Church group', partyLimit: null })
        .expect(200);
      expect(changed.body.data).toMatchObject({
        label: 'Church group',
        plusOnes: 2,
        partyLimit: null,
      });

      const refused = await ctx
        .http()
        .delete(`/api/v1/open-links/${main.id}`)
        .set(owner.auth)
        .expect(409);
      expect(refused.body.code).toBe('DEFAULT_LINK');
      await ctx
        .http()
        .delete(`/api/v1/open-links/${created.body.data.id}`)
        .set(owner.auth)
        .expect(204);
      expect(await openLinks()).toHaveLength(1);
      await page(`/api/i/tolu-marco/trad?l=${created.body.data.code}`).expect(
        404,
      );
    });

    it('is for the couple and their planner only', async () => {
      const planner = await addMember('planner', PLANNER_PHONE);
      const contributor = await addMember('contributor', CONTRIBUTOR_PHONE);
      const stranger = await signInWithPhone(ctx, STRANGER_PHONE);
      const [main] = await openLinks();

      await ctx
        .http()
        .get(`/api/v1/invitations/${trad}/open-links`)
        .set(planner.auth)
        .expect(200);
      await ctx
        .http()
        .get(`/api/v1/invitations/${trad}/open-links`)
        .set(contributor.auth)
        .expect(403);
      await ctx
        .http()
        .get(`/api/v1/invitations/${trad}/open-links`)
        .set(stranger.auth)
        .expect(404);
      await ctx
        .http()
        .patch(`/api/v1/open-links/${main.id}`)
        .set(stranger.auth)
        .send({ accepting: false })
        .expect(404);
      await ctx
        .http()
        .get(`/api/v1/invitations/${trad}/open-links`)
        .expect(401);
    });
  });
});
