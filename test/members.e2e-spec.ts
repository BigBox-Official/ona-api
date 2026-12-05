import { randomUUID } from 'node:crypto';
import {
  clearDatabase,
  createTestApp,
  signInAndRestore,
  signInWithPhone,
  type SignedIn,
  type TestContext,
} from './support/test-app';

const OWNER_PHONE = '+2348012345678';
const COHOST_PHONE = '+2348011110000';
const PLANNER_PHONE = '+2348011112222';
const AUNTY_PHONE = '+2348011113333';
const OTHER_PHONE = '+2348087654321';
const BROWSER =
  'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';

type Body = Record<string, any>;

describe('Hosts and helpers (e2e)', () => {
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
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  const invite = (body: Body, as = owner) =>
    ctx
      .http()
      .post(`/api/v1/weddings/${weddingId}/members`)
      .set(as.auth)
      .send(body);

  const tokenOf = (inviteUrl: string) => inviteUrl.split('/').at(-1) as string;

  const join = (token: string, as: SignedIn) =>
    ctx.http().post('/api/v1/members/join').set(as.auth).send({ token });

  /** Invites and signs in a helper with the given rules. */
  async function helper(
    role: 'cohost' | 'planner' | 'contributor',
    phone: string,
    rules: Body = {},
  ) {
    const res = await invite({
      role,
      displayName: role === 'contributor' ? 'Aunty Funmi' : `The ${role}`,
      phone,
      ...(role === 'contributor' && { allowedInvitationIds: [trad], ...rules }),
    }).expect(201);
    const user = await signInWithPhone(ctx, phone);
    await join(tokenOf(res.body.data.inviteUrl), user).expect(200);
    return { user, memberId: res.body.data.member.id as string };
  }

  const addParty = async (body: Body, as = owner) =>
    (
      await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/parties`)
        .set(as.auth)
        .send(body)
        .expect(201)
    ).body.data as Body;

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

  describe('inviting', () => {
    it('invites a helper with a link and a WhatsApp message to send from your own phone', async () => {
      const res = await invite({
        role: 'contributor',
        displayName: 'Aunty Funmi',
        phone: '+234 801 111 3333',
        quota: 10,
        allowedInvitationIds: [trad, white],
        plusOneCap: 1,
        requiresApproval: true,
      }).expect(201);
      const { member, inviteUrl, message, whatsappUrl } = res.body.data as Body;

      expect(inviteUrl).toMatch(/^http:\/\/localhost:3000\/h\/[\w-]{24}$/);
      expect(message).toBe(
        `Hi Aunty Funmi! I've added you as a helper for our wedding guest list on Ona. Please add your guests for the Traditional and White wedding here: ${inviteUrl}`,
      );
      expect(whatsappUrl).toBe(
        `https://wa.me/2348011113333?text=${encodeURIComponent(message)}`,
      );
      expect(member).toMatchObject({
        role: 'contributor',
        name: 'Aunty Funmi',
        phone: AUNTY_PHONE,
        status: 'invited',
        joinedAt: null,
        isYou: false,
        contributor: {
          quota: 10,
          plusOneCap: 1,
          requiresApproval: true,
          partiesAdded: 0,
          pendingApproval: 0,
        },
      });
      // Only the token's hash is kept.
      const row = await ctx.db.weddingMember.findUniqueOrThrow({
        where: { id: member.id },
      });
      expect(row.inviteTokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(row.inviteTokenHash).not.toBe(tokenOf(inviteUrl));

      const list = await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}/members`)
        .set(owner.auth)
        .expect(200);
      expect(
        (list.body.data as Body[]).map((m) => [m.role, m.status, m.isYou]),
      ).toEqual([
        ['owner', 'joined', true],
        ['contributor', 'invited', false],
      ]);
    });

    it('checks the invite: who can send it, the rules and repeats', async () => {
      const planner = await helper('planner', PLANNER_PHONE);
      await invite(
        {
          role: 'contributor',
          displayName: 'X',
          phone: OTHER_PHONE,
          allowedInvitationIds: [trad],
        },
        planner.user,
      ).expect(403);

      const noEvents = await invite({
        role: 'contributor',
        displayName: 'X',
        phone: OTHER_PHONE,
      }).expect(422);
      expect(noEvents.body).toMatchObject({ field: 'allowedInvitationIds' });
      await invite({
        role: 'contributor',
        displayName: 'X',
        phone: OTHER_PHONE,
        allowedInvitationIds: [randomUUID()],
      }).expect(422);
      const rules = await invite({
        role: 'cohost',
        displayName: 'X',
        phone: OTHER_PHONE,
        quota: 3,
      }).expect(422);
      expect(rules.body.field).toBe('role');
      await invite({
        role: 'owner',
        displayName: 'X',
        phone: OTHER_PHONE,
      }).expect(422);
      await invite({ role: 'cohost', displayName: 'X' }).expect(422);

      const repeat = await invite({
        role: 'cohost',
        displayName: 'X',
        phone: PLANNER_PHONE,
      }).expect(409);
      expect(repeat.body.code).toBe('ALREADY_INVITED');
    });
  });

  describe('joining', () => {
    it('shows the invite before sign-in, with only the helper’s own events', async () => {
      const res = await invite({
        role: 'contributor',
        displayName: 'Aunty Funmi',
        phone: AUNTY_PHONE,
        quota: 10,
        allowedInvitationIds: [white],
      }).expect(201);
      const token = tokenOf(res.body.data.inviteUrl);

      const landing = await ctx
        .http()
        .get(`/api/v1/public/helpers/${token}`)
        .expect(200);
      expect(landing.body.data).toEqual({
        nameA: 'Tolu',
        nameB: 'Marco',
        name: 'Aunty Funmi',
        role: 'contributor',
        phone: AUNTY_PHONE,
        invitedBy: null,
        events: [{ id: white, label: 'White wedding', date: '2027-06-12' }],
        rules: { quota: 10, plusOneCap: null, requiresApproval: false },
      });

      // The guest app's cut-down card: no role, phone or rules.
      const card = await ctx
        .http()
        .get(`/api/v1/public/helpers/${token}/card`)
        .expect(200);
      expect(card.body.data).toEqual({
        nameA: 'Tolu',
        nameB: 'Marco',
        firstName: 'Aunty',
        events: [{ label: 'White wedding', date: '2027-06-12' }],
      });
      for (const dead of [
        'AAAAAAAAAAAAAAAAAAAAAAAA',
        'short',
        'x'.repeat(90),
      ]) {
        const gone = await ctx
          .http()
          .get(`/api/v1/public/helpers/${dead}/card`)
          .expect(404);
        expect(gone.body.code).toBe('NOT_FOUND');
      }

      // The link's preview card, then on to the web app.
      const page = await ctx
        .http()
        .get(`/h/${token}`)
        .set('user-agent', BROWSER)
        .expect(200);
      expect(page.text).toContain(
        '<meta property="og:title" content="Help with Tolu &amp; Marco&#39;s guest list"',
      );
      expect(page.text).toContain(
        `content="0;url=http://localhost:4200/h/${token}"`,
      );
      expect(page.headers['cache-control']).toBe('no-store');

      await ctx
        .http()
        .get('/api/v1/public/helpers/AAAAAAAAAAAAAAAAAAAAAAAA')
        .expect(404);
      await ctx
        .http()
        .get('/h/AAAAAAAAAAAAAAAAAAAAAAAA')
        .set('user-agent', BROWSER)
        .expect(404);
    });

    it('lets a contributor join only with the number they were invited on, once', async () => {
      const res = await invite({
        role: 'contributor',
        displayName: 'Aunty Funmi',
        phone: AUNTY_PHONE,
        allowedInvitationIds: [trad],
      }).expect(201);
      const token = tokenOf(res.body.data.inviteUrl);

      // A forwarded link is no use to someone else.
      const stranger = await signInWithPhone(ctx, OTHER_PHONE);
      const mismatch = await join(token, stranger).expect(403);
      expect(mismatch.body).toMatchObject({
        code: 'PHONE_MISMATCH',
        message:
          'This invite is for the number ending 3333. Sign in with that number, or ask the couple to update it.',
      });
      // They have a number, just not this one: nothing to add.
      expect(mismatch.body).not.toHaveProperty('canAddPhone');

      const aunty = await signInWithPhone(ctx, AUNTY_PHONE);
      const joined = await join(token, aunty).expect(200);
      expect(joined.body.data).toEqual({ weddingId, role: 'contributor' });
      await join(token, aunty).expect(404); // spent
      await ctx.http().get(`/api/v1/public/helpers/${token}`).expect(404);

      const weddings = await ctx
        .http()
        .get('/api/v1/weddings')
        .set(aunty.auth)
        .expect(200);
      expect(weddings.body.data).toMatchObject([
        { id: weddingId, role: 'contributor' },
      ]);
    });

    it('lets an account without a phone add the invited number, then join, with no second account', async () => {
      const res = await invite({
        role: 'contributor',
        displayName: 'Aunty Funmi',
        phone: AUNTY_PHONE,
        allowedInvitationIds: [trad],
      }).expect(201);
      const token = tokenOf(res.body.data.inviteUrl);

      // Signed up with Apple, so the account has no phone yet.
      const identityToken = await ctx.apple.sign(
        { sub: 'apple-aunty' },
        { issuer: 'https://appleid.apple.com', audience: 'com.bigbox.ona' },
      );
      const signedIn = await ctx
        .http()
        .post('/api/v1/auth/apple')
        .send({ identityToken, purpose: 'invite', platform: 'ios' })
        .expect(200);
      const auth = { Authorization: `Bearer ${signedIn.body.data.access}` };
      const apple = { auth } as SignedIn;

      const mismatch = await join(token, apple).expect(403);
      expect(mismatch.body).toMatchObject({
        code: 'PHONE_MISMATCH',
        message:
          'This invite is for the number ending 3333. Add that number to your account to join.',
        canAddPhone: true,
      });

      // The app runs the change-phone code flow, then tries again.
      await ctx
        .http()
        .post('/api/v1/auth/phone/start')
        .set(auth)
        .send({ phone: AUNTY_PHONE, purpose: 'change-phone' })
        .expect(204);
      await ctx
        .http()
        .patch('/api/v1/me')
        .set(auth)
        .send({ phone: AUNTY_PHONE, code: ctx.messaging.lastCode(AUNTY_PHONE) })
        .expect(200);
      await join(token, apple).expect(200);
      expect(await ctx.db.user.count({ where: { deletedAt: null } })).toBe(2);
    });

    it('lets co-hosts join with any sign-in, but not twice onto the same wedding', async () => {
      const res = await invite({
        role: 'cohost',
        displayName: 'Ade',
        phone: COHOST_PHONE,
      }).expect(201);
      const someone = await signInWithPhone(ctx, OTHER_PHONE);
      await join(tokenOf(res.body.data.inviteUrl), someone).expect(200);

      const again = await invite({
        role: 'planner',
        displayName: 'Ade again',
        phone: PLANNER_PHONE,
      }).expect(201);
      const already = await join(
        tokenOf(again.body.data.inviteUrl),
        someone,
      ).expect(409);
      expect(already.body.code).toBe('ALREADY_MEMBER');
    });
  });

  describe('contributors see only their own guests', () => {
    it('adds guests within the rules: events, plus-ones and the guest limit', async () => {
      const { user: aunty } = await helper('contributor', AUNTY_PHONE, {
        quota: 2,
        plusOneCap: 1,
      });

      const first = await addParty({ name: 'Bisi' }, aunty);
      expect(first).toMatchObject({
        source: 'contributor',
        approval: 'none',
        allowance: 1,
      });
      expect((first.invitations as Body[]).map((r) => r.invitationId)).toEqual([
        trad,
      ]); // their events by default

      const otherEvent = await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/parties`)
        .set(aunty.auth)
        .send({ name: 'X', invitationIds: [white] })
        .expect(422);
      expect(otherEvent.body.message).toBe(
        'Pick from the events you’re helping with.',
      );
      const tooMany = await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/parties`)
        .set(aunty.auth)
        .send({ name: 'X', allowance: 3 })
        .expect(422);
      expect(tooMany.body.message).toBe(
        'You can give each guest up to 1 plus-one.',
      );
      await ctx
        .http()
        .patch(`/api/v1/parties/${first.id}`)
        .set(aunty.auth)
        .send({ allowance: 2 })
        .expect(422);

      await addParty({ name: 'Segun' }, aunty);
      const full = await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/parties`)
        .set(aunty.auth)
        .send({ name: 'Third' })
        .expect(409);
      expect(full.body).toMatchObject({
        code: 'QUOTA_REACHED',
        message:
          'You’ve added all 2 of your guests. Ask the couple if you need more.',
      });

      // Removing one frees a place.
      await ctx
        .http()
        .delete(`/api/v1/parties/${first.id}`)
        .set(aunty.auth)
        .expect(204);
      await addParty({ name: 'Third' }, aunty);
    });

    it('never shows a contributor anyone else’s guests, however they ask', async () => {
      const { user: aunty } = await helper('contributor', AUNTY_PHONE);
      const { user: uncle } = await helper('contributor', OTHER_PHONE);
      const hosts = await addParty({
        name: 'Host guest Adebayo',
        phone: '+2348031234567',
        invitationIds: [trad],
      });
      const unclesGuest = await addParty(
        { name: 'Uncle guest Adebayo' },
        uncle,
      );
      const mine = await addParty({ name: 'Aunty guest Adebayo' }, aunty);

      const list = async (query: Body) =>
        (
          await ctx
            .http()
            .get(`/api/v1/weddings/${weddingId}/parties`)
            .query(query)
            .set(aunty.auth)
            .expect(200)
        ).body as {
          data: Body[];
          pagination: Body;
        };
      for (const query of [
        {},
        { search: 'adebayo' },
        { invitation: trad },
        { status: 'not-sent', invitation: trad },
        { sort: 'added' },
      ]) {
        const page = await list(query);
        expect(
          page.data.map((p) => p.id),
          JSON.stringify(query),
        ).toEqual([mine.id]);
        expect(page.pagination.total).toBe(1);
      }

      for (const id of [hosts.id, unclesGuest.id]) {
        await ctx
          .http()
          .get(`/api/v1/parties/${id}`)
          .set(aunty.auth)
          .expect(404);
        await ctx
          .http()
          .patch(`/api/v1/parties/${id}`)
          .set(aunty.auth)
          .send({ name: 'Mine now' })
          .expect(404);
        await ctx
          .http()
          .delete(`/api/v1/parties/${id}`)
          .set(aunty.auth)
          .expect(404);
        await ctx
          .http()
          .post(`/api/v1/parties/${id}/invitations/${trad}/sent`)
          .set(aunty.auth)
          .expect(404);
      }

      // Same phone as the host's guest: added and flagged for the couple, never shown to her.
      const dupe = await addParty(
        { name: 'Mrs Adebayo', phone: '+2348031234567' },
        aunty,
      );
      expect(dupe.possibleDuplicateOfId).toBeNull();
      expect(
        (await ctx.db.party.findUniqueOrThrow({ where: { id: dupe.id } }))
          .possibleDuplicateOfId,
      ).toBe(hosts.id);
      const imported = await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/parties/import`)
        .set(aunty.auth)
        .send({
          importId: randomUUID(),
          rows: [{ name: 'Imported', phone: '+2348031234567' }],
        })
        .expect(201);
      expect(imported.body.data.results).toEqual([
        { row: 0, outcome: 'added', partyId: expect.any(String) },
      ]);

      // Everything about the whole guest list is the couple's.
      for (const path of [
        'summary',
        'lists/dietary',
        'export?preset=full',
        'duplicates',
        'members',
      ]) {
        await ctx
          .http()
          .get(`/api/v1/weddings/${weddingId}/${path}`)
          .set(aunty.auth)
          .expect(403);
      }
      await ctx
        .http()
        .get(`/api/v1/parties/${mine.id}/activity`)
        .set(aunty.auth)
        .expect(403);
      await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/parties/bulk`)
        .set(aunty.auth)
        .send({ action: 'mark-sent', partyIds: [mine.id], invitationId: trad })
        .expect(403);
      await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/realtime-ticket`)
        .set(aunty.auth)
        .expect(403);
    });

    it('shows a contributor only their events, on the wedding and on their guests', async () => {
      const { user: aunty } = await helper('contributor', AUNTY_PHONE);
      await ctx
        .http()
        .patch(`/api/v1/invitations/${trad}`)
        .set(owner.auth)
        .send({ access: 'code' })
        .expect(200);
      const party = await addParty({ name: 'Bisi' }, aunty);

      const wedding = await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}`)
        .set(aunty.auth)
        .expect(200);
      expect(
        (wedding.body.data.invitations as Body[]).map((i) => [
          i.id,
          i.accessCode,
        ]),
      ).toEqual([[trad, null]]);
      await ctx
        .http()
        .get(`/api/v1/invitations/${trad}`)
        .set(aunty.auth)
        .expect(403);

      // The couple also invites her guest to the white wedding: she still sees only the trad.
      await ctx
        .http()
        .patch(`/api/v1/parties/${party.id}`)
        .set(owner.auth)
        .send({ invitationIds: [trad, white] })
        .expect(200);
      const seen = await ctx
        .http()
        .get(`/api/v1/parties/${party.id}`)
        .set(aunty.auth)
        .expect(200);
      expect(
        (seen.body.data.invitations as Body[]).map((r) => r.invitationId),
      ).toEqual([trad]);

      // Her edits can't drop what she can't see.
      await ctx
        .http()
        .patch(`/api/v1/parties/${party.id}`)
        .set(aunty.auth)
        .send({ invitationIds: [trad] })
        .expect(200);
      const full = await ctx
        .http()
        .get(`/api/v1/parties/${party.id}`)
        .set(owner.auth)
        .expect(200);
      expect(
        new Set(
          (full.body.data.invitations as Body[]).map((r) => r.invitationId),
        ),
      ).toEqual(new Set([trad, white]));
      await ctx
        .http()
        .post(`/api/v1/parties/${party.id}/invitations/${white}/sent`)
        .set(aunty.auth)
        .expect(422);
    });
  });

  describe('approval', () => {
    it('holds a contributor’s guest until the couple says yes', async () => {
      await publish(trad);
      const planner = await helper('planner', PLANNER_PHONE);
      const { user: aunty } = await helper('contributor', AUNTY_PHONE, {
        requiresApproval: true,
      });
      const party = await addParty({ name: 'Bisi' }, aunty);
      expect(party.approval).toBe('pending');
      expect(party.invitations[0].status).toBe('needs-approval');
      const token = party.invitations[0].token as string;
      const page = () =>
        ctx.http().get(`/i/tolu-marco/p/${token}`).set('user-agent', BROWSER);

      await page().expect(404); // not invited yet
      const send = await ctx
        .http()
        .post(`/api/v1/parties/${party.id}/invitations/${trad}/sent`)
        .set(aunty.auth)
        .expect(409);
      expect(send.body.code).toBe('AWAITING_APPROVAL');
      await ctx
        .http()
        .post(`/api/v1/parties/${party.id}/approve`)
        .set(aunty.auth)
        .expect(403);

      const approved = await ctx
        .http()
        .post(`/api/v1/parties/${party.id}/approve`)
        .set(planner.user.auth)
        .expect(200);
      expect(approved.body.data).toMatchObject({ approval: 'approved' });
      expect(approved.body.data.invitations[0].status).toBe('not-sent');
      await page().expect(200);
      await ctx
        .http()
        .post(`/api/v1/parties/${party.id}/approve`)
        .set(owner.auth)
        .expect(409);
    });

    it('takes a turned-down guest off the list; restoring follows who restores it', async () => {
      const { user: aunty } = await helper('contributor', AUNTY_PHONE, {
        requiresApproval: true,
      });
      const party = await addParty({ name: 'Bisi' }, aunty);

      await ctx
        .http()
        .post(`/api/v1/parties/${party.id}/decline-approval`)
        .set(owner.auth)
        .expect(204);
      await ctx
        .http()
        .get(`/api/v1/parties/${party.id}`)
        .set(aunty.auth)
        .expect(404);

      // Her restoring it puts it back in the queue; the couple restoring it is their OK.
      const mine = await ctx
        .http()
        .post(`/api/v1/parties/${party.id}/restore`)
        .set(aunty.auth)
        .expect(200);
      expect(mine.body.data.approval).toBe('pending');
      await ctx
        .http()
        .post(`/api/v1/parties/${party.id}/decline-approval`)
        .set(owner.auth)
        .expect(204);
      const theirs = await ctx
        .http()
        .post(`/api/v1/parties/${party.id}/restore`)
        .set(owner.auth)
        .expect(200);
      expect(theirs.body.data.approval).toBe('approved');

      const activity = await ctx.db.activity.findMany({
        where: { partyId: party.id },
        orderBy: { at: 'asc' },
      });
      expect(activity.map((a) => a.kind)).toEqual([
        'added',
        'approval_declined',
        'restored',
        'approval_declined',
        'restored',
      ]);
    });
  });

  describe('managing helpers', () => {
    it('shows a contributor their "My guests" header, and lets helpers leave', async () => {
      const aunty = await helper('contributor', AUNTY_PHONE, {
        quota: 5,
        plusOneCap: 2,
        requiresApproval: true,
      });
      const planner = await helper('planner', PLANNER_PHONE);
      const party = await addParty(
        { name: 'Mr & Mrs Bello', invitationIds: [trad] },
        aunty.user,
      );
      const detail = (as: SignedIn) =>
        ctx.http().get(`/api/v1/weddings/${weddingId}`).set(as.auth);

      const mine = (await detail(aunty.user).expect(200)).body.data as Body;
      expect(mine).toMatchObject({
        nameA: 'Tolu',
        nameB: 'Marco',
        role: 'contributor',
        myGuests: {
          added: 1,
          pendingApproval: 1,
          quota: 5,
          plusOneCap: 2,
          requiresApproval: true,
        },
      });
      expect(mine.invitations).toMatchObject([
        { id: trad, kind: 'traditional', date: '2027-06-11' },
      ]);
      expect((await detail(owner).expect(200)).body.data.myGuests).toBeNull();

      // "Stop helping with this wedding".
      await ctx
        .http()
        .delete(`/api/v1/weddings/${weddingId}/members/me`)
        .set(aunty.user.auth)
        .expect(204);
      await detail(aunty.user).expect(404);
      const kept = await ctx
        .http()
        .get(`/api/v1/parties/${party.id}`)
        .set(owner.auth)
        .expect(200);
      expect(kept.body.data.addedBy).toMatchObject({ name: 'Aunty Funmi' });

      // The owner can't leave; anyone else can, even once the wedding is past.
      const owners = await ctx
        .http()
        .delete(`/api/v1/weddings/${weddingId}/members/me`)
        .set(owner.auth)
        .expect(403);
      expect(owners.body.message).toBe(
        "You own this wedding, so you can't leave it.",
      );
      await ctx.db.invitation.updateMany({
        where: { weddingId },
        data: { date: new Date('2026-01-01T00:00:00Z') },
      });
      await ctx
        .http()
        .delete(`/api/v1/weddings/${weddingId}/members/me`)
        .set(planner.user.auth)
        .expect(204);
      await detail(planner.user).expect(404);
    });

    it('changes rules and roles, re-sends invites and removes helpers', async () => {
      const res = await invite({
        role: 'contributor',
        displayName: 'Aunty',
        phone: AUNTY_PHONE,
        allowedInvitationIds: [trad],
      }).expect(201);
      const memberId = res.body.data.member.id as string;
      const oldToken = tokenOf(res.body.data.inviteUrl);

      // Wrong number? Fix it before she joins, and send a fresh link.
      await ctx
        .http()
        .patch(`/api/v1/members/${memberId}`)
        .set(owner.auth)
        .send({ phone: OTHER_PHONE, quota: 5 })
        .expect(200);
      const resent = await ctx
        .http()
        .post(`/api/v1/members/${memberId}/resend`)
        .set(owner.auth)
        .expect(200);
      const token = tokenOf(resent.body.data.inviteUrl);
      expect(token).not.toBe(oldToken);
      await ctx.http().get(`/api/v1/public/helpers/${oldToken}`).expect(404);
      const aunty = await signInWithPhone(ctx, OTHER_PHONE);
      await join(token, aunty).expect(200);
      await ctx
        .http()
        .post(`/api/v1/members/${memberId}/resend`)
        .set(owner.auth)
        .expect(409);
      await ctx
        .http()
        .patch(`/api/v1/members/${memberId}`)
        .set(owner.auth)
        .send({ phone: AUNTY_PHONE })
        .expect(422);

      const guest = await addParty({ name: 'Bisi' }, aunty);
      const changed = await ctx
        .http()
        .patch(`/api/v1/members/${memberId}`)
        .set(owner.auth)
        .send({ role: 'planner' })
        .expect(200);
      expect(changed.body.data).toMatchObject({ role: 'planner' });
      expect(changed.body.data.contributor).toBeUndefined();
      await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}/summary`)
        .set(aunty.auth)
        .expect(200); // straight away

      const ownerId = (
        await ctx.db.weddingMember.findFirstOrThrow({
          where: { weddingId, role: 'owner' },
        })
      ).id;
      await ctx
        .http()
        .patch(`/api/v1/members/${ownerId}`)
        .set(owner.auth)
        .send({ role: 'cohost' })
        .expect(403);
      await ctx
        .http()
        .delete(`/api/v1/members/${ownerId}`)
        .set(owner.auth)
        .expect(403);

      await ctx
        .http()
        .delete(`/api/v1/members/${memberId}`)
        .set(owner.auth)
        .expect(204);
      await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}`)
        .set(aunty.auth)
        .expect(404);
      // Her guest stays, still showing who added them.
      const kept = await ctx
        .http()
        .get(`/api/v1/parties/${guest.id}`)
        .set(owner.auth)
        .expect(200);
      expect(kept.body.data.addedBy).toMatchObject({ memberId, name: 'Aunty' });
    });

    it('shows each helper’s progress on Home', async () => {
      const { user: aunty, memberId } = await helper(
        'contributor',
        AUNTY_PHONE,
        { quota: 5, requiresApproval: true },
      );
      await addParty({ name: 'Bisi' }, aunty);
      await addParty({ name: 'Segun' }, aunty);
      const summary = await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}/summary`)
        .set(owner.auth)
        .expect(200);
      expect(summary.body.data.needsAttention.contributors).toEqual([
        { memberId, name: 'Aunty Funmi', quota: 5, used: 2, pending: 2 },
      ]);
      expect(summary.body.data.needsAttention.approvals).toBe(2);
    });
  });

  describe('when the owner deletes their account', () => {
    it('hands the wedding to the co-host who joined first, and keeps it live', async () => {
      const { user: cohost, memberId } = await helper('cohost', COHOST_PHONE);
      await ctx
        .http()
        .delete('/api/v1/me')
        .set(owner.auth)
        .send({ confirm: 'DELETE' })
        .expect(204);

      const wedding = await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}`)
        .set(cohost.auth)
        .expect(200);
      expect(wedding.body.data.role).toBe('owner');
      expect(
        (
          await ctx.db.weddingMember.findUniqueOrThrow({
            where: { id: memberId },
          })
        ).role,
      ).toBe('owner');

      // Signing back in restores the account, as a co-host now.
      const back = await signInAndRestore(ctx, OWNER_PHONE);
      const restored = await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}`)
        .set(back.auth)
        .expect(200);
      expect(restored.body.data.role).toBe('cohost');
    });

    it('previews exactly what deleting the account does to each wedding', async () => {
      // Tolu & Marco: a co-host (who joined first) and a later one.
      const { user: cohost } = await helper('cohost', COHOST_PHONE);
      const later = await helper('cohost', PLANNER_PHONE);
      await ctx.db.weddingMember.update({
        where: { id: later.memberId },
        data: { displayName: 'Marco Romano' },
      });
      await addParty({ name: 'Bisi' });

      // Ada & Obi: owned, no co-host, one guest, one invitation live.
      const solo = await ctx
        .http()
        .post('/api/v1/weddings')
        .set(owner.auth)
        .send({
          nameA: 'Ada',
          nameB: 'Obi',
          timezone: 'Africa/Lagos',
          events: [
            { kind: 'traditional', date: '2027-08-01' },
            { kind: 'white', date: '2027-08-02' },
          ],
        })
        .expect(201);
      const soloId = solo.body.data.id as string;
      const [soloTrad] = (solo.body.data.invitations as Body[]).map(
        ({ id }) => id,
      );
      await ctx
        .http()
        .post(`/api/v1/weddings/${soloId}/parties`)
        .set(owner.auth)
        .send({ name: 'Kemi' })
        .expect(201);
      await ctx.db.invitation.update({
        where: { id: soloTrad },
        data: { state: 'live' },
      });

      // Kola & Femi: someone else's, where this account is a planner.
      const other = await signInWithPhone(ctx, OTHER_PHONE);
      const theirs = await ctx
        .http()
        .post('/api/v1/weddings')
        .set(other.auth)
        .send({
          nameA: 'Kola',
          nameB: 'Femi',
          timezone: 'Africa/Lagos',
          events: [{ kind: 'civil', date: '2027-09-01' }],
        })
        .expect(201);
      await ctx.db.weddingMember.create({
        data: {
          weddingId: theirs.body.data.id,
          userId: owner.userId,
          role: 'planner',
          joinedAt: new Date(),
        },
      });
      // A wedding this account was removed from isn't listed.
      const gone = await ctx
        .http()
        .post('/api/v1/weddings')
        .set(other.auth)
        .send({
          nameA: 'Zara',
          nameB: 'Yemi',
          timezone: 'Africa/Lagos',
          events: [{ kind: 'civil', date: '2027-10-01' }],
        })
        .expect(201);
      await ctx.db.weddingMember.create({
        data: {
          weddingId: gone.body.data.id,
          userId: owner.userId,
          role: 'cohost',
          joinedAt: new Date(),
          removedAt: new Date(),
        },
      });

      const preview = await ctx
        .http()
        .get('/api/v1/me/deletion-preview')
        .set(owner.auth)
        .expect(200);
      expect(preview.body.data).toEqual([
        {
          weddingId: soloId,
          nameA: 'Ada',
          nameB: 'Obi',
          role: 'owner',
          outcome: 'offline',
          invitations: 2,
          liveInvitations: 1,
          parties: 1,
        },
        {
          weddingId,
          nameA: 'Tolu',
          nameB: 'Marco',
          role: 'owner',
          outcome: 'transfers',
          successorName: 'The cohost',
        },
        {
          weddingId: theirs.body.data.id,
          nameA: 'Kola',
          nameB: 'Femi',
          role: 'planner',
          outcome: 'leaves',
        },
      ]);

      // And the deletion does what the preview said.
      await ctx
        .http()
        .delete('/api/v1/me')
        .set(owner.auth)
        .send({ confirm: 'DELETE' })
        .expect(204);
      const handed = await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}`)
        .set(cohost.auth)
        .expect(200);
      expect(handed.body.data.role).toBe('owner');
      expect(
        (await ctx.db.wedding.findUniqueOrThrow({ where: { id: soloId } }))
          .deletedAt,
      ).not.toBeNull();
      expect(
        (
          await ctx.db.wedding.findUniqueOrThrow({
            where: { id: theirs.body.data.id },
          })
        ).deletedAt,
      ).toBeNull();
    });

    it('takes a wedding with no co-host offline, as before', async () => {
      const planner = await helper('planner', PLANNER_PHONE);
      await ctx
        .http()
        .delete('/api/v1/me')
        .set(owner.auth)
        .send({ confirm: 'DELETE' })
        .expect(204);
      await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}`)
        .set(planner.user.auth)
        .expect(404);
    });
  });
});
