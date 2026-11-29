import {
  clearDatabase,
  createTestApp,
  signInAsAdmin as signInAdmin,
  signInWithPhone,
  type SignedIn,
  type TestContext,
} from './support/test-app';

const ADMIN_PHONE = '+2348010000001';
const OTHER_ADMIN_PHONE = '+2348010000002';
const OWNER_PHONE = '+2348012345678';
const USER_PHONE = '+2348087654321';
const BROWSER =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';

type Body = Record<string, any>;

const TRACK = {
  title: 'A Thousand Years',
  version: 'Solo piano',
  durationSec: 214,
  sampleUrl: 'https://cdn.example.com/music/thousand-years-sample.aac',
  opusUrl: 'https://cdn.example.com/music/thousand-years.opus',
  aacUrl: 'https://cdn.example.com/music/thousand-years.aac',
  license: 'Licensed from Example Music, 2026–2028',
};

describe('Platform admin (e2e)', () => {
  let ctx: TestContext;
  let admin: SignedIn;
  let owner: SignedIn;
  let weddingId: string;
  let trad: string;

  /** Password and authenticator code through Ona Admin's sign-in. */
  const signInAsAdmin = (phone: string): Promise<SignedIn> =>
    signInAdmin(ctx, phone);

  const get = (path: string, who: SignedIn = admin) =>
    ctx.http().get(`/api/v1/admin${path}`).set(who.auth);

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    admin = await signInAsAdmin(ADMIN_PHONE);
    owner = await signInWithPhone(ctx, OWNER_PHONE);
    const res = await ctx
      .http()
      .post('/api/v1/weddings')
      .set(owner.auth)
      .send({
        nameA: 'Tolu',
        nameB: 'Marco',
        timezone: 'Africa/Lagos',
        events: [{ kind: 'traditional', date: '2027-06-11' }],
      })
      .expect(201);
    weddingId = res.body.data.id;
    trad = res.body.data.invitations[0].id;
    const draft = await ctx
      .http()
      .get(`/api/v1/invitations/${trad}/draft`)
      .set(owner.auth)
      .expect(200);
    const content = draft.body.data.content as Body;
    await ctx
      .http()
      .put(`/api/v1/invitations/${trad}/draft`)
      .set(owner.auth)
      .send({ ...content, where: { ...content.where, venue: 'Ọ̀rẹ́ Gardens' } })
      .expect(200);
    await ctx
      .http()
      .post(`/api/v1/invitations/${trad}/publish`)
      .set(owner.auth)
      .expect(200);
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  async function addGuest(party: Body = {}) {
    const res = await ctx
      .http()
      .post(`/api/v1/weddings/${weddingId}/parties`)
      .set(owner.auth)
      .send({
        name: 'Mr & Mrs Okafor',
        phone: '+2348031234567',
        email: 'amara@example.com',
        allowance: 1,
        members: [{ name: 'Amara Okafor' }, { name: 'Chidi Okafor' }],
        invitationIds: [trad],
        ...party,
      })
      .expect(201);
    return res.body.data as Body;
  }

  async function adminLogs(operation: string) {
    const res = await get(
      `/audit-logs?action=admin&operation=${operation}`,
    ).expect(200);
    return res.body.data as Body[];
  }

  describe('access', () => {
    it('is for platform admins only', async () => {
      await ctx.http().get('/api/v1/admin/stats').expect(401);
      const res = await get('/stats', owner).expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
      await get('/stats').expect(200);
    });

    it('rechecks the role in the database, so a demotion applies at once', async () => {
      const other = await signInAsAdmin(OTHER_ADMIN_PHONE);
      await get('/stats', other).expect(200);
      await ctx
        .http()
        .patch(`/api/v1/admin/users/${other.userId}/role`)
        .set(admin.auth)
        .send({ role: 'USER' })
        .expect(200);
      // Their token still says ADMIN for up to 15 minutes, but the demotion
      // ended their Ona Admin session.
      await get('/stats', other).expect(401);
    });

    it('never lets an admin change, suspend or delete their own account', async () => {
      const role = await ctx
        .http()
        .patch(`/api/v1/admin/users/${admin.userId}/role`)
        .set(admin.auth)
        .send({ role: 'USER' })
        .expect(409);
      expect(role.body.code).toBe('CANNOT_ACT_ON_SELF');
      await ctx
        .http()
        .post(`/api/v1/admin/users/${admin.userId}/suspend`)
        .set(admin.auth)
        .send({ reason: 'Testing the rules' })
        .expect(409);
      await ctx
        .http()
        .delete(`/api/v1/admin/users/${admin.userId}`)
        .set(admin.auth)
        .send({ confirm: 'DELETE' })
        .expect(409);
    });
  });

  it('counts the platform', async () => {
    await addGuest();
    await ctx.db.partyInvitation.updateMany({
      data: { response: 'attending', repliedAt: new Date() },
    });
    const res = await get('/stats').expect(200);
    const stats = res.body.data as Body;
    expect(stats.users).toMatchObject({
      total: 2,
      active: 2,
      admins: 1,
      suspended: 0,
      newLast7Days: 2,
    });
    expect(stats.weddings).toMatchObject({ total: 1, active: 1, suspended: 0 });
    expect(stats.invitations).toEqual({ live: 1, draft: 0 });
    expect(stats.guests).toMatchObject({
      parties: 1,
      people: 2,
      repliesLast7Days: 1,
      attendingLast7Days: 1,
      declinedLast7Days: 0,
    });
  });

  it('lists keepsake jobs across weddings, filtered by status, never with a file link', async () => {
    const base = { weddingId, requestedByUserId: owner.userId, options: {} };
    await ctx.db.keepsake.create({
      data: { ...base, status: 'ready', fileKey: 'k/1.pdf' },
    });
    const failed = await ctx.db.keepsake.create({
      data: { ...base, status: 'failed' },
    });
    const res = await get('/keepsakes?status=failed').expect(200);
    expect(res.body.data).toEqual([
      expect.objectContaining({
        id: failed.id,
        status: 'failed',
        weddingId,
        nameA: 'Tolu',
        slug: 'tolu-marco',
      }),
    ]);
    expect(res.body.pagination.total).toBe(1);
    const all = await get(`/keepsakes?weddingId=${weddingId}`).expect(200);
    expect(all.body.data).toHaveLength(2);
    expect(JSON.stringify(all.body)).not.toMatch(
      /fileKey|k\/1\.pdf|downloadUrl/,
    );
  });

  describe('users', () => {
    it('lists and searches accounts, newest first, a page at a time', async () => {
      const user = await signInWithPhone(ctx, USER_PHONE);
      const page1 = await get('/users?limit=2').expect(200);
      expect(page1.body.pagination).toMatchObject({
        total: 3,
        limit: 2,
        hasNextPage: true,
      });
      expect((page1.body.data as Body[]).map((u) => u.id)).toEqual([
        user.userId,
        owner.userId,
      ]);
      const page2 = await get(
        `/users?limit=2&cursor=${page1.body.pagination.nextCursor}`,
      ).expect(200);
      expect((page2.body.data as Body[]).map((u) => u.id)).toEqual([
        admin.userId,
      ]);

      // A phone number however it's typed.
      const byPhone = await get('/users?search=0808 765 4321').expect(200);
      expect((byPhone.body.data as Body[]).map((u) => u.id)).toEqual([
        user.userId,
      ]);
      const admins = await get('/users?role=ADMIN').expect(200);
      expect((admins.body.data as Body[]).map((u) => u.id)).toEqual([
        admin.userId,
      ]);
    });

    it('shows an account’s devices and weddings, never a credential', async () => {
      const res = await get(`/users/${owner.userId}`).expect(200);
      const user = res.body.data as Body;
      expect(user).toMatchObject({
        phone: OWNER_PHONE,
        status: 'active',
        providers: ['phone'],
        weddings: 1,
      });
      expect(user.sessions).toHaveLength(1);
      expect(user.memberships).toEqual([
        expect.objectContaining({
          weddingId,
          nameA: 'Tolu',
          role: 'owner',
          weddingStatus: 'active',
        }),
      ]);
      const raw = JSON.stringify(res.body);
      expect(raw).not.toMatch(/refreshTokenHash|codeHash|token/i);
    });

    it('suspends an account: signed out everywhere, sign-in refused, until lifted', async () => {
      const user = await signInWithPhone(ctx, USER_PHONE);
      await ctx.http().get('/api/v1/me').set(user.auth).expect(200);
      // A reason other admins can act on, not a word.
      const short = await ctx
        .http()
        .post(`/api/v1/admin/users/${user.userId}/suspend`)
        .set(admin.auth)
        .send({ reason: 'Spam' })
        .expect(422);
      expect(short.body.field).toBe('reason');

      const res = await ctx
        .http()
        .post(`/api/v1/admin/users/${user.userId}/suspend`)
        .set(admin.auth)
        .send({ reason: 'Spam invitations' })
        .expect(200);
      expect(res.body.data).toMatchObject({
        status: 'suspended',
        suspendedReason: 'Spam invitations',
        sessions: [],
      });
      await ctx.http().get('/api/v1/me').set(user.auth).expect(401);

      await ctx
        .http()
        .post('/api/v1/auth/phone/start')
        .send({ phone: USER_PHONE, purpose: 'signin' })
        .expect(204);
      const refused = await ctx
        .http()
        .post('/api/v1/auth/phone/verify')
        .send({
          phone: USER_PHONE,
          code: ctx.messaging.lastCode(USER_PHONE),
          purpose: 'signin',
          platform: 'ios',
        })
        .expect(403);
      expect(refused.body.code).toBe('ACCOUNT_SUSPENDED');

      const [log] = await adminLogs('user.suspended');
      expect(log).toMatchObject({
        actorUserId: admin.userId,
        meta: { userId: user.userId, reason: 'Spam invitations' },
      });

      await ctx
        .http()
        .delete(`/api/v1/admin/users/${user.userId}/suspend`)
        .set(admin.auth)
        .expect(200);
      await signInWithPhone(ctx, USER_PHONE);
    });

    it('won’t suspend or delete another admin until they’re demoted', async () => {
      const other = await signInAsAdmin(OTHER_ADMIN_PHONE);
      const res = await ctx
        .http()
        .post(`/api/v1/admin/users/${other.userId}/suspend`)
        .set(admin.auth)
        .send({ reason: 'Left the team' })
        .expect(409);
      expect(res.body.code).toBe('TARGET_IS_ADMIN');
      await ctx
        .http()
        .delete(`/api/v1/admin/users/${other.userId}`)
        .set(admin.auth)
        .send({ confirm: 'DELETE' })
        .expect(409);
    });

    it('promotes an active account with a temporary password, never through an app sign-in', async () => {
      const user = await signInWithPhone(ctx, USER_PHONE);
      const res = await ctx
        .http()
        .patch(`/api/v1/admin/users/${user.userId}/role`)
        .set(admin.auth)
        .send({ role: 'ADMIN' })
        .expect(200);
      expect(res.body.data.role).toBe('ADMIN');
      expect(res.body.data.temporaryPassword.temporaryPassword).toMatch(
        /^[A-Z2-9]{5}(-[A-Z2-9]{5}){3}$/,
      );
      expect(res.body.data.adminPassword).toMatchObject({
        state: 'temporary',
        setByUserId: admin.userId,
        twoStep: { state: 'pending' },
      });
      // Their phone sign-in, even fresh, says ADMIN but isn't an Ona Admin session.
      const again = await signInWithPhone(ctx, USER_PHONE);
      const denied = await get('/stats', again).expect(403);
      expect(denied.body.code).toBe('ADMIN_PASSWORD_SIGN_IN');
      const [log] = await adminLogs('user.role_changed');
      expect(log.meta).toMatchObject({
        from: 'USER',
        to: 'ADMIN',
        temporaryPassword: true,
      });
      // The password itself is never logged.
      expect(JSON.stringify(log)).not.toContain(
        res.body.data.temporaryPassword.temporaryPassword,
      );
    });

    it('signs an account out of every device', async () => {
      const user = await signInWithPhone(ctx, USER_PHONE);
      const res = await ctx
        .http()
        .post(`/api/v1/admin/users/${user.userId}/sign-out`)
        .set(admin.auth)
        .expect(200);
      expect(res.body.data).toEqual({ count: 1 });
      await ctx.http().get('/api/v1/me').set(user.auth).expect(401);
    });

    it('deletes an account the way DELETE /me does', async () => {
      await ctx
        .http()
        .delete(`/api/v1/admin/users/${owner.userId}`)
        .set(admin.auth)
        .send({ confirm: 'DELETE' })
        .expect(204);
      const res = await get(`/users/${owner.userId}`).expect(200);
      expect(res.body.data.status).toBe('deleted');
      const wedding = await get(`/weddings/${weddingId}`).expect(200);
      expect(wedding.body.data.status).toBe('offline');
      await ctx.http().get('/i/tolu-marco/trad').expect(404);
    });
  });

  describe('weddings', () => {
    it('lists and shows weddings with their events and reply counts', async () => {
      await addGuest();
      const list = await get('/weddings?search=marco').expect(200);
      expect(list.body.data).toEqual([
        expect.objectContaining({
          id: weddingId,
          status: 'active',
          state: 'upcoming',
          nextEventDate: '2027-06-11',
          owner: { userId: owner.userId, name: null },
          invitationCount: 1,
          liveInvitationCount: 1,
          partyCount: 1,
        }),
      ]);

      const res = await get(`/weddings/${weddingId}`).expect(200);
      const detail = res.body.data as Body;
      expect(detail.counts).toMatchObject({ parties: 1, people: 2 });
      expect(detail.members).toEqual([
        expect.objectContaining({ userId: owner.userId, role: 'owner' }),
      ]);
      expect(detail.invitations).toEqual([
        expect.objectContaining({
          id: trad,
          state: 'live',
          date: '2027-06-11',
          ended: false,
          url: expect.stringMatching(/\/i\/tolu-marco\/trad$/),
          replies: { invited: 1, attending: 0, declined: 0, awaiting: 1 },
        }),
      ]);
    });

    it('shows the full guest list, logs the look, and leaves out link tokens', async () => {
      const guest = await addGuest();
      const res = await get(`/weddings/${weddingId}/parties`).expect(200);
      const [party] = res.body.data as Body[];
      expect(party).toMatchObject({
        id: guest.id,
        phone: '+2348031234567',
        email: 'amara@example.com',
        members: [
          expect.objectContaining({ name: 'Amara Okafor', position: 0 }),
          expect.objectContaining({ name: 'Chidi Okafor', position: 1 }),
        ],
        invitations: [
          expect.objectContaining({
            invitationId: trad,
            response: 'none',
            attending: 0,
          }),
        ],
      });
      expect(JSON.stringify(res.body)).not.toContain(
        guest.invitations[0].token,
      );

      await get(`/weddings/${weddingId}/parties?search=chidi`).expect(200);
      const logs = await adminLogs('wedding.guests_viewed');
      expect(logs.map((log) => log.meta)).toEqual([
        expect.objectContaining({
          weddingId,
          total: 1,
          searched: true,
          limit: 25,
        }),
        expect.objectContaining({
          weddingId,
          total: 1,
          searched: false,
          limit: 25,
        }),
      ]);
      // The search term itself is never logged: it can be a guest's name.
      expect(JSON.stringify(logs)).not.toContain('chidi');
    });

    describe('numbered pages and the one-entry-per-look audit', () => {
      const guestsPath = () => `/weddings/${weddingId}/parties`;

      async function addGuests(count: number) {
        for (let i = 0; i < count; i++) {
          await addGuest({
            name: `Guest ${i}`,
            phone: null,
            email: null,
            members: [{ name: `Person ${i}` }],
          });
        }
      }

      it('page 1 equals the default, page 2 equals following nextCursor, pageCount is right', async () => {
        await addGuests(5);
        const plain = await get(`${guestsPath()}?limit=2`).expect(200);
        const one = await get(`${guestsPath()}?limit=2&page=1`).expect(200);
        expect(one.body.data).toEqual(plain.body.data);
        expect(one.body.pagination).toMatchObject({
          page: 1,
          pageCount: 3,
          total: 5,
        });
        const viaCursor = await get(
          `${guestsPath()}?limit=2&cursor=${plain.body.pagination.nextCursor}`,
        ).expect(200);
        const two = await get(`${guestsPath()}?limit=2&page=2`).expect(200);
        expect(two.body.data).toEqual(viaCursor.body.data);
        expect(two.body.pagination.page).toBe(2);
        expect(viaCursor.body.pagination.page).toBeUndefined();
      });

      it('a page past the end is empty with the real total', async () => {
        await addGuests(3);
        const res = await get(`${guestsPath()}?limit=2&page=9`).expect(200);
        expect(res.body.data).toEqual([]);
        expect(res.body.pagination).toMatchObject({ total: 3, pageCount: 2 });
      });

      it('refuses page with cursor, and pages too far down', async () => {
        const both = await get(`${guestsPath()}?page=2&cursor=abc`).expect(422);
        expect(both.body).toMatchObject({
          code: 'VALIDATION_FAILED',
          field: 'page',
        });
        const far = await get(`${guestsPath()}?page=101&limit=100`).expect(200);
        expect(far.body.data).toEqual([]);
        const tooFar = await get(`${guestsPath()}?page=102&limit=100`).expect(
          422,
        );
        expect(tooFar.body.field).toBe('page');
        await get('/users?page=0').expect(422);
      });

      it('pageCount is at least 1, and counts whole pages', async () => {
        const empty = await get(`${guestsPath()}?limit=25`).expect(200);
        expect(empty.body.pagination.pageCount).toBe(1);
        await addGuests(2);
        const exact = await get(`${guestsPath()}?limit=2`).expect(200);
        expect(exact.body.pagination.pageCount).toBe(1);
        await addGuests(1);
        const over = await get(`${guestsPath()}?limit=2`).expect(200);
        expect(over.body.pagination.pageCount).toBe(2);
      });

      it('numbered pages work on the other admin lists', async () => {
        await get('/users?limit=1&page=2').expect(200);
        await get('/weddings?limit=1&page=1').expect(200);
        await get('/keepsakes?limit=1&page=1').expect(200);
        const logs = await get('/audit-logs?limit=1&page=1').expect(200);
        expect(logs.body.pagination.page).toBe(1);
      });

      it('logs one entry for a look, not one per page or page size', async () => {
        await addGuests(3);
        await get(`${guestsPath()}?limit=1`).expect(200);
        await get(`${guestsPath()}?limit=1&page=2`).expect(200);
        await get(`${guestsPath()}?limit=2&page=2`).expect(200);
        const logs = await adminLogs('wedding.guests_viewed');
        expect(logs).toHaveLength(1);
        expect(logs[0].meta).toMatchObject({
          total: 3,
          searched: false,
          includeRemoved: false,
          limit: 1,
        });
      });

      it('logs every search, never with the term', async () => {
        await addGuest({ name: 'Ada', members: [{ name: 'Ada' }] });
        await get(`${guestsPath()}?search=ada`).expect(200);
        await get(`${guestsPath()}?search=bola`).expect(200);
        const logs = await adminLogs('wedding.guests_viewed');
        expect(logs).toHaveLength(2);
        expect(JSON.stringify(logs)).not.toMatch(/ada|bola/i);
      });

      it('logs again when includeRemoved changes, and for opened=true', async () => {
        await get(guestsPath()).expect(200);
        await get(`${guestsPath()}?includeRemoved=true`).expect(200);
        await get(`${guestsPath()}?includeRemoved=true`).expect(200);
        expect(await adminLogs('wedding.guests_viewed')).toHaveLength(2);
        await get(`${guestsPath()}?opened=true`).expect(200);
        await get(`${guestsPath()}?opened=true`).expect(200);
        expect(await adminLogs('wedding.guests_viewed')).toHaveLength(4);
      });

      it('logs again once the window has lapsed', async () => {
        await get(guestsPath()).expect(200);
        const keys = await ctx.redis.keys('*admin:guests-look:*');
        expect(keys).toHaveLength(1);
        await ctx.redis.del(keys[0].replace(/^ona:/, ''));
        await get(guestsPath()).expect(200);
        expect(await adminLogs('wedding.guests_viewed')).toHaveLength(2);
      });

      it("another admin's look doesn't suppress this admin's entry", async () => {
        const other = await signInAsAdmin(OTHER_ADMIN_PHONE);
        await get(guestsPath(), other).expect(200);
        await get(guestsPath()).expect(200);
        expect(await adminLogs('wedding.guests_viewed')).toHaveLength(2);
      });

      it('still logs when Redis is down', async () => {
        const set = vi
          .spyOn(ctx.redis, 'set')
          .mockRejectedValueOnce(new Error('down'));
        await get(guestsPath()).expect(200);
        set.mockRestore();
        expect(await adminLogs('wedding.guests_viewed')).toHaveLength(1);
      });
    });

    it('suspends a wedding: guest links 404, hosts read-only, until lifted', async () => {
      const guest = await addGuest();
      const token = guest.invitations[0].token as string;
      await ctx.http().get('/i/tolu-marco/trad').expect(200);

      await ctx
        .http()
        .post(`/api/v1/admin/weddings/${weddingId}/suspend`)
        .set(admin.auth)
        .send({ reason: 'Phishing page' })
        .expect(200);

      await ctx.http().get('/i/tolu-marco/trad').expect(404);
      await ctx.http().get(`/i/tolu-marco/p/${token}`).expect(404);
      await ctx
        .http()
        .post('/api/v1/public/rsvp')
        .set('user-agent', BROWSER)
        .send({
          token,
          response: 'declined',
          members: [{ name: 'Amara Okafor' }],
        })
        .expect(404);

      const read = await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}`)
        .set(owner.auth)
        .expect(200);
      expect(read.body.data.suspended).toBe(true);
      const write = await ctx
        .http()
        .patch(`/api/v1/weddings/${weddingId}`)
        .set(owner.auth)
        .send({ nameA: 'Tolulope' })
        .expect(403);
      expect(write.body).toMatchObject({
        code: 'WEDDING_SUSPENDED',
        message:
          'This wedding is paused by Ona, so nothing can be changed. Contact us if you think this is a mistake.',
      });
      // The switcher marks it "Paused by Ona", and the reason stays with admins.
      const switcher = await ctx
        .http()
        .get('/api/v1/weddings')
        .set(owner.auth)
        .expect(200);
      expect(switcher.body.data[0].suspended).toBe(true);
      expect(JSON.stringify(switcher.body)).not.toContain('Phishing page');

      await ctx
        .http()
        .delete(`/api/v1/admin/weddings/${weddingId}/suspend`)
        .set(admin.auth)
        .expect(200);
      await ctx.http().get('/i/tolu-marco/trad').expect(200);
      const lifted = await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}`)
        .set(owner.auth)
        .expect(200);
      expect(lifted.body.data.suspended).toBe(false);
    });
  });

  describe('music', () => {
    it('adds, turns off and deletes library tracks', async () => {
      const created = await ctx
        .http()
        .post('/api/v1/admin/music')
        .set(admin.auth)
        .send(TRACK)
        .expect(201);
      const trackId = created.body.data.id as string;
      expect(created.body.data).toMatchObject({
        ...TRACK,
        active: true,
        invitationCount: 0,
      });

      const picker = await ctx.http().get('/api/v1/music').expect(200);
      expect((picker.body.data as Body[]).map((t) => t.id)).toContain(trackId);

      await ctx
        .http()
        .patch(`/api/v1/invitations/${trad}`)
        .set(owner.auth)
        .send({ musicTrackId: trackId })
        .expect(200);
      const inUse = await ctx
        .http()
        .delete(`/api/v1/admin/music/${trackId}`)
        .set(admin.auth)
        .expect(409);
      expect(inUse.body.code).toBe('TRACK_IN_USE');

      await ctx
        .http()
        .patch(`/api/v1/admin/music/${trackId}`)
        .set(admin.auth)
        .send({ active: false })
        .expect(200);
      const hidden = await ctx.http().get('/api/v1/music').expect(200);
      expect((hidden.body.data as Body[]).map((t) => t.id)).not.toContain(
        trackId,
      );
      const all = await get('/music').expect(200);
      expect(all.body.data).toEqual([
        expect.objectContaining({
          id: trackId,
          active: false,
          invitationCount: 1,
        }),
      ]);

      await ctx
        .http()
        .patch(`/api/v1/invitations/${trad}`)
        .set(owner.auth)
        .send({ musicTrackId: null })
        .expect(200);
      await ctx
        .http()
        .delete(`/api/v1/admin/music/${trackId}`)
        .set(admin.auth)
        .expect(204);
      expect((await adminLogs('music.deleted'))[0].meta.title).toBe(
        TRACK.title,
      );
    });

    it('takes https links only', async () => {
      const res = await ctx
        .http()
        .post('/api/v1/admin/music')
        .set(admin.auth)
        .send({ ...TRACK, opusUrl: 'http://cdn.example.com/a.opus' })
        .expect(422);
      expect(res.body.field).toBe('opusUrl');
    });
  });
});
