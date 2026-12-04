import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { CustomConfigService } from '../src/shared/config/config.service';
import {
  clearDatabase,
  createTestApp,
  signInWithPhone,
  type SignedIn,
  type TestContext,
} from './support/test-app';

const SECRET = 'a'.repeat(64);

type Body = Record<string, any>;

describe('Guest page cache purge (e2e)', () => {
  const calls: Array<{ secret: string; tags: string[] }> = [];
  let status = 200;
  let server: Server;
  let url: string;
  let ctx: TestContext;
  let owner: SignedIn;
  let weddingId: string;
  let trad: string;
  let white: string;

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        calls.push({
          secret: String(req.headers['x-ona-revalidate']),
          tags: (
            JSON.parse(Buffer.concat(chunks).toString()) as {
              tags: string[];
            }
          ).tags,
        });
        res.statusCode = status === 200 ? 204 : status;
        res.end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/revalidate`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));

  beforeEach(async () => {
    calls.length = 0;
    status = 200;
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    owner = await signInWithPhone(ctx, '+2348012345678');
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
    // Only now: setting the wedding up isn't what is under test.
    Object.assign(ctx.app.get(CustomConfigService).env, {
      guestRevalidate: { url, secret: SECRET },
    });
  });
  afterEach(() => ctx.app.close());

  const publish = async (invitationId: string) => {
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
      .send({ ...content, where: { ...content.where, venue: 'The Gardens' } })
      .expect(200);
    return ctx
      .http()
      .post(`/api/v1/invitations/${invitationId}/publish`)
      .set(owner.auth);
  };

  it('tells the guest app which open page to drop when an invitation is published', async () => {
    await publish(trad).then((res) => expect(res.status).toBe(200));
    expect(calls).toEqual([{ secret: SECRET, tags: ['open:tolu-marco:trad'] }]);
  });

  it('purges every open page of a wedding under its new and old link names', async () => {
    await ctx
      .http()
      .patch(`/api/v1/weddings/${weddingId}`)
      .set(owner.auth)
      .send({ slug: 'tolu-and-marco' })
      .expect(200);
    expect(calls).toHaveLength(1);
    expect([...calls[0].tags].sort()).toEqual([
      'wedding:tolu-and-marco',
      'wedding:tolu-marco',
    ]);

    // A change that isn't to the names or link name sends nothing.
    calls.length = 0;
    await ctx
      .http()
      .patch(`/api/v1/weddings/${weddingId}`)
      .set(owner.auth)
      .send({ currency: 'USD' })
      .expect(200);
    expect(calls).toEqual([]);
  });

  it('does not wait for a publish when the access code or an open link changes', async () => {
    await ctx
      .http()
      .patch(`/api/v1/invitations/${trad}`)
      .set(owner.auth)
      .send({ access: 'code' })
      .expect(200);
    expect(calls.map((c) => c.tags)).toEqual([['open:tolu-marco:trad']]);

    calls.length = 0;
    const link = await ctx
      .http()
      .post(`/api/v1/invitations/${trad}/open-links`)
      .set(owner.auth)
      .send({ label: 'Church group' })
      .expect(201);
    const linkId = link.body.data.id as string;
    await ctx
      .http()
      .patch(`/api/v1/open-links/${linkId}`)
      .set(owner.auth)
      .send({ accepting: false })
      .expect(200);
    await ctx
      .http()
      .delete(`/api/v1/open-links/${linkId}`)
      .set(owner.auth)
      .expect(204);
    expect(calls.map((c) => c.tags)).toEqual([
      ['open:tolu-marco:trad'],
      ['open:tolu-marco:trad'],
      ['open:tolu-marco:trad'],
    ]);
  });

  it('purges an invitation that is deleted, and only that one', async () => {
    await ctx
      .http()
      .delete(`/api/v1/invitations/${white}`)
      .set(owner.auth)
      .expect(204);
    expect(calls.map((c) => c.tags)).toEqual([['open:tolu-marco:white']]);
  });

  it('never fails the change when the guest app is down, slow to answer or refuses', async () => {
    status = 401;
    await publish(trad).then((res) => expect(res.status).toBe(200));
    expect(calls).toHaveLength(1);

    // Nothing is listening any more.
    await new Promise((resolve) => server.close(resolve));
    const res = await ctx
      .http()
      .patch(`/api/v1/invitations/${trad}`)
      .set(owner.auth)
      .send({ access: 'anyone' })
      .expect(200);
    expect(res.body.data.access).toBe('anyone');
    // Bring it back for the tests after this one.
    await new Promise<void>((resolve) =>
      server.listen(Number(new URL(url).port), resolve),
    );
  });

  it('sends nothing, and looks nothing up, without the two settings', async () => {
    Object.assign(ctx.app.get(CustomConfigService).env, {
      guestRevalidate: undefined,
    });
    await publish(trad).then((res) => expect(res.status).toBe(200));
    expect(calls).toEqual([]);
  });
});
