import {
  clearDatabase,
  createTestApp,
  signInAsAdmin,
  signInWithPhone,
  type SignedIn,
  type TestContext,
} from './support/test-app';

const ADMIN_PHONE = '+2348010000001';
const OTHER_ADMIN_PHONE = '+2348010000002';
const USER_PHONE = '+2348012345678';

type Body = Record<string, any>;

describe('Admin: contact form messages (e2e)', () => {
  let ctx: TestContext;
  let admin: SignedIn;

  const get = (path: string, as = admin) =>
    ctx.http().get(`/api/v1/admin/contact-messages${path}`).set(as.auth);
  const patch = (path: string, body: object, as = admin) =>
    ctx
      .http()
      .patch(`/api/v1/admin/contact-messages${path}`)
      .set(as.auth)
      .send(body);

  const submit = (body: Body = {}) =>
    ctx
      .http()
      .post('/api/v1/public/contact')
      .send({
        topic: 'payment',
        name: 'Amara Okafor',
        email: 'amara@example.com',
        message: 'I paid for Signature but it still says locked.',
        recaptchaToken: 'token',
        ...body,
      })
      .expect(204);

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    admin = await signInAsAdmin(ctx, ADMIN_PHONE);
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  it('lists newest first with filters, search and the unread count', async () => {
    await submit({ name: 'First Sender', email: 'first@example.com' });
    await submit({
      topic: 'privacy',
      name: 'Second Sender',
      email: 'second@example.com',
      message: 'Please delete my guest details.',
    });
    await submit({
      topic: 'wedding',
      name: 'Third Sender',
      email: 't@example.com',
    });

    const all = await get('').expect(200);
    expect(all.body.data.map((m: Body) => m.name)).toEqual([
      'Third Sender',
      'Second Sender',
      'First Sender',
    ]);
    expect(all.body.data[0]).toMatchObject({
      status: 'new',
      handledByUserId: null,
      handledByName: null,
      handledAt: null,
      recaptchaScore: null,
      message: expect.any(String),
    });
    expect(all.body.pagination.total).toBe(3);

    const privacy = await get('?topic=privacy').expect(200);
    expect(privacy.body.data.map((m: Body) => m.name)).toEqual([
      'Second Sender',
    ]);

    const found = await get('?search=DELETE my guest').expect(200);
    expect(found.body.data.map((m: Body) => m.name)).toEqual(['Second Sender']);
    expect(
      (await get('?search=first@example').expect(200)).body.data,
    ).toHaveLength(1);

    const unread = await get('?status=new&limit=1').expect(200);
    expect(unread.body.pagination.total).toBe(3);

    const page = await get('?limit=2').expect(200);
    expect(page.body.data).toHaveLength(2);
    expect(page.body.pagination.hasNextPage).toBe(true);
    const next = await get(
      `?limit=2&cursor=${page.body.pagination.nextCursor}`,
    ).expect(200);
    expect(next.body.data.map((m: Body) => m.name)).toEqual(['First Sender']);

    await get('?status=gone').expect(422);
    await get('?topic=sales').expect(422);
  });

  it('opening a message changes nothing; marking it records who and when', async () => {
    await submit();
    const id = (await get('').expect(200)).body.data[0].id;

    expect((await get(`/${id}`).expect(200)).body.data.status).toBe('new');

    const second = await signInAsAdmin(ctx, OTHER_ADMIN_PHONE);
    await ctx.db.user.update({
      where: { id: second.userId },
      data: { name: 'Second Admin' },
    });
    const read = await patch(`/${id}`, { status: 'read' }, second).expect(200);
    expect(read.body.data).toMatchObject({
      status: 'read',
      handledByUserId: second.userId,
      handledByName: 'Second Admin',
      handledAt: expect.any(String),
    });

    // Finishing it makes the finisher the handler.
    const done = await patch(`/${id}`, { status: 'done' }).expect(200);
    expect(done.body.data).toMatchObject({
      status: 'done',
      handledByUserId: admin.userId,
    });

    // Repeating it changes nothing and logs nothing new.
    const before = await ctx.db.auditLog.count();
    await patch(`/${id}`, { status: 'done' }).expect(200);
    expect(await ctx.db.auditLog.count()).toBe(before);

    const back = await patch(`/${id}`, { status: 'new' }).expect(200);
    expect(back.body.data).toMatchObject({
      status: 'new',
      handledByUserId: null,
      handledAt: null,
    });

    await patch(`/${id}`, { status: 'archived' }).expect(422);
    await patch('/00000000-0000-4000-8000-000000000000', {
      status: 'read',
    }).expect(404);
  });

  it('deletes for good and audits the ids, never the words', async () => {
    await submit({ message: 'A private message about sesame allergies.' });
    const id = (await get('').expect(200)).body.data[0].id;
    await patch(`/${id}`, { status: 'read' }).expect(200);
    await ctx
      .http()
      .delete(`/api/v1/admin/contact-messages/${id}`)
      .set(admin.auth)
      .expect(204);
    await get(`/${id}`).expect(404);
    expect(await ctx.db.contactMessage.count()).toBe(0);

    const logs = await ctx.db.auditLog.findMany({
      where: { action: 'admin' },
      orderBy: { at: 'asc' },
    });
    const ops = logs.map((l) => (l.meta as Body).operation);
    expect(ops).toEqual(
      expect.arrayContaining(['contact.status_changed', 'contact.deleted']),
    );
    expect(JSON.stringify(logs)).not.toContain('sesame');
    expect(JSON.stringify(logs)).not.toContain('amara@example.com');
    expect(
      logs.find((l) => (l.meta as Body).operation === 'contact.deleted')?.meta,
    ).toMatchObject({
      contactMessageId: id,
      topic: 'payment',
      status: 'read',
    });
  });

  it('is for platform admins only', async () => {
    await submit();
    const user = await signInWithPhone(ctx, USER_PHONE);
    await get('', user).expect(403);
    await ctx.http().get('/api/v1/admin/contact-messages').expect(401);
  });

  it('is in the admin API document, not the apps’', async () => {
    const adminDoc = await ctx
      .http()
      .get('/admin-api-docs/swagger/api-json')
      .expect(200);
    expect(
      adminDoc.body.paths['/api/v1/admin/contact-messages']?.get,
    ).toBeDefined();
    expect(
      adminDoc.body.paths['/api/v1/admin/contact-messages/{id}']?.patch,
    ).toBeDefined();
    const appDoc = await ctx
      .http()
      .get('/api-docs/swagger/api-json')
      .expect(200);
    expect(appDoc.body.paths['/api/v1/admin/contact-messages']).toBeUndefined();
  });
});
