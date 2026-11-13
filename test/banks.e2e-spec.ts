import {
  clearDatabase,
  createTestApp,
  signInWithPhone,
  type SignedIn,
  type TestContext,
} from './support/test-app';

const PHONE = '+2348012345678';

type Body = Record<string, any>;

describe('Banks (e2e)', () => {
  let ctx: TestContext;
  let user: SignedIn;

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    ctx.banks.calls = { listBanks: 0, resolveAccount: 0 };
    ctx.banks.failing = false;
    user = await signInWithPhone(ctx, PHONE);
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  describe('GET /banks', () => {
    it('is open: the wizard runs before sign-up', async () => {
      const res = await ctx.http().get('/api/v1/banks?country=NG').expect(200);
      expect(res.body.data).toHaveLength(3);
    });

    it('lists a country’s banks, accepting any letter case', async () => {
      const res = await ctx
        .http()
        .get('/api/v1/banks?country=ng')
        .set(user.auth)
        .expect(200);
      expect(res.body.data).toEqual([
        { name: 'Access Bank', code: '044' },
        { name: 'GTBank', code: '058' },
        { name: 'Zenith Bank', code: '057' },
      ]);
      expect(res.headers['cache-control']).toMatch(/private, max-age=\d+/);
    });

    it('rejects a missing or unsupported country', async () => {
      await ctx.http().get('/api/v1/banks').set(user.auth).expect(422);
      const res = await ctx
        .http()
        .get('/api/v1/banks?country=US')
        .set(user.auth)
        .expect(422);
      expect(res.body.success).toBe(false);
    });

    it('asks the provider once, then serves the cache', async () => {
      for (let i = 0; i < 3; i++) {
        await ctx
          .http()
          .get('/api/v1/banks?country=GH')
          .set(user.auth)
          .expect(200);
      }
      expect(ctx.banks.calls.listBanks).toBe(1);
      await ctx
        .http()
        .get('/api/v1/banks?country=NG')
        .set(user.auth)
        .expect(200);
      expect(ctx.banks.calls.listBanks).toBe(2);
    });

    it('serves the last good list when the provider is down, and says so when there is none', async () => {
      ctx.banks.failing = true;
      const down = await ctx
        .http()
        .get('/api/v1/banks?country=KE')
        .set(user.auth)
        .expect(503);
      expect(down.body.code).toBe('BANKS_UNAVAILABLE');

      ctx.banks.failing = false;
      await ctx
        .http()
        .get('/api/v1/banks?country=KE')
        .set(user.auth)
        .expect(200);
      // The fresh copy expires, the month-long one stays.
      await ctx.redis.del('banks:stub:KE');
      ctx.banks.failing = true;
      const stale = await ctx
        .http()
        .get('/api/v1/banks?country=KE')
        .set(user.auth)
        .expect(200);
      expect(stale.body.data).toEqual([{ name: 'Equity Bank', code: '68' }]);
    });
  });

  describe('POST /banks/resolve', () => {
    const resolve = (body: Body) =>
      ctx.http().post('/api/v1/banks/resolve').set(user.auth).send(body);

    it('is open too, limited by address when nobody is signed in', async () => {
      const body = {
        country: 'NG',
        bankCode: '058',
        accountNumber: '0001234567',
      };
      const send = () => ctx.http().post('/api/v1/banks/resolve').send(body);
      const res = await send().expect(200);
      expect(res.body.data.status).toBe('verified');

      // Seeded (the per-minute throttle would trip first): this address has
      // used its 10 for the hour.
      // `call` skips the client's `ona:` key prefix, so the pattern and result are raw.
      const [key] = (await ctx.redis.call(
        'KEYS',
        'ona:banks:resolve:ip:*',
      )) as string[];
      expect(key).toBeDefined();
      expect(key).not.toMatch(/127\.0\.0\.1|::1/); // addresses are hashed
      await ctx.redis.set(key.replace(/^ona:/, ''), 10);
      const limited = await send().expect(429);
      expect(limited.body.code).toBe('TOO_MANY_REQUESTS');

      // A signed-in caller from the same address has their own allowance.
      await resolve(body).expect(200);
    });

    it('treats a bad token as anonymous, not an error', async () => {
      await ctx
        .http()
        .post('/api/v1/banks/resolve')
        .set({ Authorization: 'Bearer not-a-token' })
        .send({ country: 'NG', bankCode: '058', accountNumber: '0001234567' })
        .expect(200);
    });

    it('returns the holder’s name, and ignores spaces in the number', async () => {
      const res = await resolve({
        country: 'NG',
        bankCode: '058',
        accountNumber: '0001 234 567',
      }).expect(200);
      expect(res.body.data).toEqual({
        status: 'verified',
        accountName: 'Okafor Ada Grace',
      });
    });

    it('never caches a lookup', async () => {
      const body = {
        country: 'GH',
        bankCode: '040',
        accountNumber: '1234567890',
      };
      await resolve(body).expect(200);
      await resolve(body).expect(200);
      expect(ctx.banks.calls.resolveAccount).toBe(2);
    });

    it('says when there is no such account', async () => {
      const res = await resolve({
        country: 'NG',
        bankCode: '058',
        accountNumber: '1234560000',
      }).expect(422);
      expect(res.body.code).toBe('ACCOUNT_NOT_FOUND');
      expect(res.body.field).toBe('accountNumber');
    });

    it('fails soft: an outage is unverified, not an error', async () => {
      const res = await resolve({
        country: 'NG',
        bankCode: '058',
        accountNumber: '1234569999',
      }).expect(200);
      expect(res.body.data).toEqual({
        status: 'unverified',
        accountName: null,
      });
    });

    it('only looks up accounts in Nigeria and Ghana', async () => {
      const res = await resolve({
        country: 'KE',
        bankCode: '68',
        accountNumber: '1234567890',
      }).expect(422);
      expect(res.body.code).toBe('COUNTRY_NOT_SUPPORTED');
      expect(ctx.banks.calls.resolveAccount).toBe(0);
    });

    it('checks the number before asking the provider', async () => {
      const res = await resolve({
        country: 'NG',
        bankCode: '058',
        accountNumber: '12345',
      }).expect(422);
      expect(res.body.field).toBe('accountNumber');
      await resolve({
        country: 'NG',
        bankCode: '058',
        accountNumber: 'abcdefghij',
      }).expect(422);
      expect(ctx.banks.calls.resolveAccount).toBe(0);
    });

    it('limits each person to 20 lookups an hour, whoever’s number it is', async () => {
      const body = {
        country: 'NG',
        bankCode: '058',
        accountNumber: '0001234567',
      };
      // Seeded, since the per-address throttle (10 a minute) would trip first.
      const hour = Math.floor(Date.now() / (60 * 60 * 1000));
      await ctx.redis.set(`banks:resolve:u:${user.userId}:${hour}`, 20);

      const res = await resolve(body).expect(429);
      expect(res.body.code).toBe('TOO_MANY_REQUESTS');
      expect(ctx.banks.calls.resolveAccount).toBe(0);

      const other = await signInWithPhone(ctx, '+2348087654321');
      await ctx
        .http()
        .post('/api/v1/banks/resolve')
        .set(other.auth)
        .send(body)
        .expect(200);
    });
  });
});
