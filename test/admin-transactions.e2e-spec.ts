import {
  clearDatabase,
  createTestApp,
  signInAsAdmin,
  signInWithPhone,
  type SignedIn,
  type TestContext,
} from './support/test-app';

type Body = Record<string, any>;

describe('Transactions and revenue in admin (e2e)', () => {
  let ctx: TestContext;
  let admin: SignedIn;
  let owner: SignedIn;
  let weddingId: string;
  let otherWeddingId: string;

  const get = (path: string, as: SignedIn = admin) =>
    ctx.http().get(`/api/v1/admin/transactions${path}`).set(as.auth);

  const newWedding = async (nameA: string) =>
    (
      await ctx
        .http()
        .post('/api/v1/weddings')
        .set(owner.auth)
        .send({
          nameA,
          nameB: 'Marco',
          timezone: 'Africa/Lagos',
          currency: 'NGN',
          events: [{ kind: 'traditional', date: '2027-06-11' }],
        })
        .expect(201)
    ).body.data.id as string;

  let counter = 0;
  const make = async (
    data: {
      provider?: 'paystack' | 'flutterwave' | 'apple';
      currency?: string;
      amount?: number;
      status?: 'pending' | 'paid' | 'refunded';
      providerRef?: string | null;
      createdAt?: Date;
      refunds?: number[];
      wedding?: string | null;
      design?: 'heirloom' | 'signature';
    } = {},
  ) => {
    counter += 1;
    const status = data.status ?? 'paid';
    const wedding = data.wedding === undefined ? weddingId : data.wedding;
    return ctx.db.paymentTransaction.create({
      data: {
        provider: data.provider ?? 'paystack',
        reference: `ona_test_${counter}_${Math.random().toString(36).slice(2, 8)}`,
        providerRef: data.providerRef ?? null,
        amount: data.amount ?? 600000,
        currency: data.currency ?? 'NGN',
        status,
        buyerUserId: owner.userId,
        ...(data.createdAt && { createdAt: data.createdAt }),
        paidAt: status === 'pending' ? null : (data.createdAt ?? new Date()),
        refundedAt: status === 'refunded' ? new Date() : null,
        ...(data.refunds && {
          refunds: {
            create: data.refunds.map((amount, index) => ({
              providerRefundId: `r${counter}-${index}`,
              amount,
            })),
          },
        }),
        ...(wedding && {
          keepsakePurchase: {
            create: { weddingId: wedding, design: data.design ?? 'heirloom' },
          },
        }),
      },
    });
  };

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    owner = await signInWithPhone(ctx, '+2348012345678');
    admin = await signInAsAdmin(ctx, '+2348010000001');
    weddingId = await newWedding('Tolu');
    otherWeddingId = await newWedding('Kemi');
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  describe('the list', () => {
    it('shows newest first, with what each paid for and what was given back', async () => {
      const older = await make({
        createdAt: new Date('2026-10-01T10:00:00Z'),
        providerRef: '6795292612',
        refunds: [250000],
      });
      const newer = await make({
        provider: 'flutterwave',
        currency: 'GBP',
        amount: 800,
        design: 'signature',
        wedding: otherWeddingId,
      });
      const res = await get('').expect(200);
      expect(res.body.data.map((t: Body) => t.id)).toEqual([
        newer.id,
        older.id,
      ]);
      expect(res.body.data[0]).toMatchObject({
        provider: 'flutterwave',
        amount: 800,
        currency: 'GBP',
        status: 'paid',
        refundedAmount: 0,
        buyerUserId: owner.userId,
        product: {
          type: 'keepsake',
          weddingId: otherWeddingId,
          nameA: 'Kemi',
          nameB: 'Marco',
          design: 'signature',
        },
      });
      expect(res.body.data[1]).toMatchObject({
        providerRef: '6795292612',
        status: 'paid',
        refundedAmount: 250000,
      });
      expect(res.body.pagination).toMatchObject({ total: 2, pageCount: 1 });
    });

    it('is paged', async () => {
      for (let i = 0; i < 3; i++) await make();
      const first = await get('?limit=2&page=1').expect(200);
      expect(first.body.data).toHaveLength(2);
      expect(first.body.pagination).toMatchObject({
        total: 3,
        pageCount: 2,
        page: 1,
        hasNextPage: true,
      });
      const second = await get('?limit=2&page=2').expect(200);
      expect(second.body.data).toHaveLength(1);
      const cursor = first.body.pagination.nextCursor as string;
      expect(
        (await get(`?limit=2&cursor=${cursor}`).expect(200)).body.data,
      ).toHaveLength(1);
      await get(`?page=2&cursor=${cursor}`).expect(422);
    });

    it('never lists an admin grant', async () => {
      await ctx.db.keepsakePurchase.create({
        data: {
          weddingId,
          design: 'signature',
          grantedByUserId: admin.userId,
        },
      });
      await make();
      expect((await get('').expect(200)).body.pagination.total).toBe(1);
    });

    it('searches by our reference, the provider’s id, or a buyer’s id', async () => {
      const a = await make({ providerRef: '6795292612' });
      await make({ providerRef: 'FLW-REF-9', provider: 'flutterwave' });
      const ids = async (search: string) =>
        (
          await get(`?search=${encodeURIComponent(search)}`).expect(200)
        ).body.data.map((t: Body) => t.id);
      expect(await ids(a.reference)).toEqual([a.id]);
      expect(await ids(a.reference.slice(0, 12))).toContain(a.id);
      expect(await ids('6795')).toEqual([a.id]);
      expect(await ids('FLW-REF')).toHaveLength(1);
      expect(await ids('nothing-like-this')).toEqual([]);
      expect(await ids(owner.userId)).toHaveLength(2);
      expect(await ids(a.id)).toEqual([a.id]);
    });

    it('filters by status, provider, currency, wedding, refunds and dates', async () => {
      const paid = await make();
      const pending = await make({ status: 'pending' });
      const gbp = await make({
        provider: 'flutterwave',
        currency: 'GBP',
        amount: 800,
      });
      const partly = await make({ refunds: [1000] });
      const fully = await make({
        status: 'refunded',
        wedding: otherWeddingId,
        createdAt: new Date('2026-09-15T00:00:00Z'),
      });
      const ids = async (query: string) =>
        (await get(query).expect(200)).body.data.map((t: Body) => t.id).sort();

      expect(await ids('?status=pending')).toEqual([pending.id]);
      expect(await ids('?provider=flutterwave')).toEqual([gbp.id]);
      expect(await ids('?currency=GBP')).toEqual([gbp.id]);
      expect(await ids(`?weddingId=${otherWeddingId}`)).toEqual([fully.id]);
      expect(await ids('?refunded=true')).toEqual([partly.id, fully.id].sort());
      expect(await ids('?from=2026-10-01')).toEqual(
        [paid.id, pending.id, gbp.id, partly.id].sort(),
      );
      expect(await ids('?to=2026-10-01')).toEqual([fully.id]);
      expect(await ids('?from=2026-09-01&to=2026-10-01')).toEqual([fully.id]);
      await get('?from=2026-10-01&to=2026-09-01').expect(422);
      await get('?currency=ngn').expect(422);
      await get('?status=lost').expect(422);
    });
  });

  describe('one transaction', () => {
    it('gives the refunds the provider confirmed, the buyer’s name and the product', async () => {
      await ctx.db.user.update({
        where: { id: owner.userId },
        data: { name: 'Tolu Adeyemi' },
      });
      const t = await make({
        providerRef: '6795292612',
        refunds: [250000, 100000],
      });
      const res = await get(`/${t.id}`).expect(200);
      expect(res.body.data).toMatchObject({
        id: t.id,
        reference: t.reference,
        providerRef: '6795292612',
        refundedAmount: 350000,
        buyer: { id: owner.userId, name: 'Tolu Adeyemi' },
        product: { type: 'keepsake', weddingId, design: 'heirloom' },
      });
      expect(
        res.body.data.refunds.map((r: Body) => [r.providerRefundId, r.amount]),
      ).toEqual([
        [`r${counter}-0`, 250000],
        [`r${counter}-1`, 100000],
      ]);
      // Never contact details.
      expect(JSON.stringify(res.body)).not.toContain('+2348012345678');
      expect(Object.keys(res.body.data.buyer).sort()).toEqual(['id', 'name']);
    });

    it('is a 404 for an unknown id', async () => {
      await get('/00000000-0000-4000-8000-000000000000').expect(404);
    });
  });

  describe('revenue', () => {
    const month = new Date().toISOString().slice(0, 7);

    beforeEach(async () => {
      await make(); // NGN paid
      await make({ refunds: [250000] }); // NGN paid, part-refunded
      await make({ status: 'pending' }); // NGN pending: not revenue
      await make({
        provider: 'flutterwave',
        currency: 'GBP',
        amount: 800,
        status: 'refunded',
      });
      await make({ provider: 'flutterwave', currency: 'GBP', amount: 800 });
      await make({ createdAt: new Date('2026-10-15T12:00:00Z') }); // NGN, last month
    });

    it('adds up gross, refunds, net and pending per currency, biggest first, never across currencies', async () => {
      const res = await get('/summary').expect(200);
      const [ngn, gbp] = res.body.data.currencies as Body[];
      expect(ngn).toMatchObject({
        currency: 'NGN',
        paidCount: 3,
        grossAmount: 1800000,
        refundedAmount: 250000,
        netAmount: 1550000,
        pendingCount: 1,
      });
      expect(gbp).toMatchObject({
        currency: 'GBP',
        paidCount: 2,
        grossAmount: 1600,
        refundedAmount: 800,
        netAmount: 800,
        pendingCount: 0,
      });
      expect(res.body.data.currencies).toHaveLength(2);
      expect(ngn.periods).toEqual([]);
      expect(ngn.providers).toMatchObject([
        { provider: 'paystack', grossAmount: 1800000 },
      ]);
      expect(gbp.providers).toMatchObject([
        { provider: 'flutterwave', grossAmount: 1600, netAmount: 800 },
      ]);
    });

    it('can split a currency by month or day, oldest first', async () => {
      const byMonth = await get('/summary?groupBy=month&currency=NGN').expect(
        200,
      );
      const [ngn] = byMonth.body.data.currencies as Body[];
      expect(ngn.periods).toMatchObject([
        { period: '2026-10', paidCount: 1, grossAmount: 600000 },
        {
          period: month,
          paidCount: 2,
          grossAmount: 1200000,
          refundedAmount: 250000,
          netAmount: 950000,
          pendingCount: 1,
        },
      ]);
      const byDay = await get('/summary?groupBy=day&currency=NGN').expect(200);
      expect(byDay.body.data.currencies[0].periods[0].period).toBe(
        '2026-10-15',
      );
    });

    it('follows the same filters as the list', async () => {
      const recent = await get('/summary?from=2026-11-01&currency=NGN').expect(
        200,
      );
      expect(recent.body.data.currencies[0]).toMatchObject({
        paidCount: 2,
        grossAmount: 1200000,
      });
      const flutterwave = await get('/summary?provider=flutterwave').expect(
        200,
      );
      expect(
        flutterwave.body.data.currencies.map((c: Body) => c.currency),
      ).toEqual(['GBP']);
      const none = await get(`/summary?weddingId=${otherWeddingId}`).expect(
        200,
      );
      expect(none.body.data.currencies).toEqual([]);
      await get('/summary?from=2026-11-01&to=2026-10-01').expect(422);
      await get('/summary?groupBy=week').expect(422);
    });
  });

  it('is for admins only', async () => {
    const t = await make();
    for (const path of ['', '/summary', `/${t.id}`]) {
      await get(path, owner).expect(403);
    }
    await ctx.http().get('/api/v1/admin/transactions').expect(401);
  });
});
