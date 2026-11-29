import { PaymentProviders } from '../src/shared/payments/payment-providers';
import { PaystackPaymentProvider } from '../src/shared/payments/paystack-payment.provider';
import { StubPaymentProvider } from '../src/shared/payments/stub-payment.provider';
import {
  clearDatabase,
  createTestApp,
  signInAsAdmin,
  signInWithPhone,
  type SignedIn,
  type TestContext,
} from './support/test-app';

type Body = Record<string, any>;

describe('Refunding a keepsake payment from admin (e2e)', () => {
  let ctx: TestContext;
  let admin: SignedIn;
  let owner: SignedIn;
  let paystack: StubPaymentProvider;
  let weddingId: string;
  let purchaseId: string;

  const refund = (body: Body = {}, id = purchaseId) =>
    ctx
      .http()
      .post(
        `/api/v1/admin/weddings/${weddingId}/keepsake-purchases/${id}/refund-payment`,
      )
      .set(admin.auth)
      .send({
        confirm: 'REFUND',
        reason: 'Buyer asked for it after a mix-up',
        ...body,
      });

  // A paid purchase (with its transaction), or a grant when `grant` is set.
  const makePurchase = async (
    data: {
      provider?: 'paystack' | 'apple';
      status?: 'paid' | 'pending' | 'refunded';
    } = {},
    grant = false,
  ): Promise<{ id: string }> => {
    if (grant) {
      return ctx.db.keepsakePurchase.create({
        data: { weddingId, design: 'heirloom', grantedByUserId: admin.userId },
      });
    }
    const transaction = await ctx.db.paymentTransaction.create({
      data: {
        provider: data.provider ?? 'paystack',
        reference: `ona_${Math.random().toString(36).slice(2)}`,
        amount: 600000,
        currency: 'NGN',
        status: data.status ?? 'paid',
        paidAt: new Date(),
        buyerUserId: owner.userId,
        keepsakePurchase: { create: { weddingId, design: 'heirloom' } },
      },
      include: { keepsakePurchase: true },
    });
    return transaction.keepsakePurchase!;
  };

  // Paystack's notification for a refund, signed like a real one.
  const notify = (
    reference: string,
    event: string,
    id: number,
    amount: number,
  ) => {
    const raw = JSON.stringify({
      event,
      data: { id: String(id), transaction_reference: reference, amount },
    });
    return ctx
      .http()
      .post('/api/v1/payments/paystack/webhook')
      .set('content-type', 'application/json')
      .set('x-paystack-signature', StubPaymentProvider.sign(raw))
      .send(raw);
  };
  const referenceOf = async () =>
    (
      await ctx.db.paymentTransaction.findFirstOrThrow({
        where: { keepsakePurchase: { id: purchaseId } },
      })
    ).reference;
  const transactionId = async () =>
    (
      await ctx.db.paymentTransaction.findFirstOrThrow({
        where: { keepsakePurchase: { id: purchaseId } },
      })
    ).id;
  // The same purchase as the wedding page, the transaction list and its detail show it.
  const seenEverywhere = async () => {
    const id = await transactionId();
    const purchase = (
      await ctx
        .http()
        .get(`/api/v1/admin/weddings/${weddingId}/keepsake-purchases`)
        .set(admin.auth)
        .expect(200)
    ).body.data.find((p: Body) => p.id === purchaseId);
    const row = (
      await ctx
        .http()
        .get('/api/v1/admin/transactions')
        .set(admin.auth)
        .expect(200)
    ).body.data.find((t: Body) => t.id === id);
    const detail = (
      await ctx
        .http()
        .get(`/api/v1/admin/transactions/${id}`)
        .set(admin.auth)
        .expect(200)
    ).body.data;
    const pick = (x: Body) => ({
      pending: x.refundPendingAmount,
      asked: x.refundRequestedAt !== null,
      refunded: x.refundedAmount,
      status: x.status,
    });
    expect(pick(row)).toEqual(pick(purchase));
    expect(pick(detail)).toEqual(pick(purchase));
    return pick(purchase);
  };

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    paystack = ctx.app
      .get(PaymentProviders)
      .byName('paystack') as StubPaymentProvider;
    owner = await signInWithPhone(ctx, '+2348012345678');
    admin = await signInAsAdmin(ctx, '+2348010000001');
    weddingId = (
      await ctx
        .http()
        .post('/api/v1/weddings')
        .set(owner.auth)
        .send({
          nameA: 'Tolu',
          nameB: 'Marco',
          timezone: 'Africa/Lagos',
          currency: 'NGN',
          events: [{ kind: 'traditional', date: '2027-06-11' }],
        })
        .expect(201)
    ).body.data.id;
    purchaseId = (await makePurchase()).id;
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  it('asks the provider for the whole price, and leaves the design unlocked until it says it is done', async () => {
    const res = await refund().expect(200);
    expect(res.body.data).toMatchObject({
      requested: true,
      amount: 600000,
      currency: 'NGN',
      partial: false,
      purchase: { id: purchaseId, status: 'paid' },
    });
    const bought = await ctx.db.paymentTransaction.findFirstOrThrow({
      where: { keepsakePurchase: { id: purchaseId } },
    });
    expect(paystack.refunds).toEqual([
      {
        reference: bought.reference,
        amount: 600000,
        currency: 'NGN',
        reason: 'Buyer asked for it after a mix-up',
      },
    ]);
    // Still paid: only the provider's notification locks it.
    expect(bought.status).toBe('paid');

    const log = await ctx.db.auditLog.findFirstOrThrow({
      where: { action: 'admin', actorUserId: admin.userId },
      orderBy: { at: 'desc' },
    });
    expect(log.meta).toMatchObject({
      operation: 'wedding.keepsake_refund_requested',
      amount: 600000,
      partial: false,
      provider: 'paystack',
    });
  });

  it('can refund part of it', async () => {
    const res = await refund({ amount: 250000 }).expect(200);
    expect(res.body.data).toMatchObject({ amount: 250000, partial: true });
    expect(paystack.refunds[0].amount).toBe(250000);
  });

  it('asks for confirmation, a reason and a sensible amount', async () => {
    for (const body of [
      { confirm: 'yes' },
      { reason: 'short' },
      { amount: 0 },
      { amount: 600001 },
      { amount: 1.5 },
    ]) {
      await refund(body).expect(422);
    }
    expect(paystack.refunds).toEqual([]);
  });

  it('stops a double click sending two refunds, and lets the admin try again after a refusal', async () => {
    await refund().expect(200);
    const again = await refund().expect(409);
    expect(again.body.code).toBe('REFUND_IN_PROGRESS');
    expect(paystack.refunds).toHaveLength(1);

    const other = (await makePurchase()).id;
    paystack.refusesRefund = true;
    const refused = await refund({}, other).expect(422);
    expect(refused.body.code).toBe('REFUND_REFUSED');
    paystack.refusesRefund = false;
    await refund({}, other).expect(200);
    expect(paystack.refunds).toHaveLength(2);
  });

  it('counts part-refunds against the price, shows what has been given back, and locks when it adds up', async () => {
    const bought = await ctx.db.paymentTransaction.findFirstOrThrow({
      where: { keepsakePurchase: { id: purchaseId } },
    });
    const refundedEvent = (id: number, amount: number) => {
      const raw = JSON.stringify({
        event: 'refund.processed',
        data: { id, transaction_reference: bought.reference, amount },
      });
      return ctx
        .http()
        .post('/api/v1/payments/paystack/webhook')
        .set('content-type', 'application/json')
        .set('x-paystack-signature', StubPaymentProvider.sign(raw))
        .send(raw);
    };
    const listed = async () =>
      (
        await ctx
          .http()
          .get(`/api/v1/admin/weddings/${weddingId}/keepsake-purchases`)
          .set(admin.auth)
          .expect(200)
      ).body.data.find((p: Body) => p.id === purchaseId);

    await refundedEvent(901, 250000).expect(200);
    await refundedEvent(901, 250000).expect(200); // announced twice
    expect(await listed()).toMatchObject({
      status: 'paid',
      refundedAmount: 250000,
    });

    // Only what is left can be refunded now.
    const tooMuch = await refund({ amount: 400000 }).expect(422);
    expect(tooMuch.body.field).toBe('amount');
    const rest = await refund().expect(200);
    expect(rest.body.data).toMatchObject({ amount: 350000, partial: false });
    expect(paystack.refunds.at(-1)?.amount).toBe(350000);

    await refundedEvent(902, 350000).expect(200);
    expect(await listed()).toMatchObject({
      status: 'refunded',
      refundedAmount: 600000,
    });
    const again = await refund().expect(422);
    expect(again.body.code).toBe('NOT_REFUNDABLE_HERE');
  });

  it('reads Paystack’s real refund notifications: pending waits, and a string id with no refund_reference still counts once', async () => {
    const bought = await ctx.db.paymentTransaction.findFirstOrThrow({
      where: { keepsakePurchase: { id: purchaseId } },
    });
    // The shape Paystack sent in test mode (24 Nov 2026).
    const notify = (event: string, status: string) => {
      const raw = JSON.stringify({
        event,
        data: {
          status,
          transaction_reference: bought.reference,
          refund_reference: null,
          amount: 250000,
          currency: 'NGN',
          id: '19305015',
          reference: '01a20d53-0c84-7144-a77f-fdd7ff7a4f5f',
        },
      });
      return ctx
        .http()
        .post('/api/v1/payments/paystack/webhook')
        .set('content-type', 'application/json')
        .set('x-paystack-signature', StubPaymentProvider.sign(raw))
        .send(raw);
    };
    const counted = () =>
      ctx.db.transactionRefund.findMany({
        where: { transactionId: bought.id },
      });

    await notify('refund.pending', 'pending').expect(200);
    expect(await counted()).toHaveLength(0);

    await notify('refund.processed', 'processed').expect(200);
    await notify('refund.processed', 'processed').expect(200);
    expect(await counted()).toMatchObject([
      { providerRefundId: '19305015', amount: 250000 },
    ]);
  });

  describe('a refund that was asked for', () => {
    it('shows as waiting on the purchase, the transaction list and the detail, until the provider confirms it', async () => {
      expect(await seenEverywhere()).toEqual({
        pending: 0,
        asked: false,
        refunded: 0,
        status: 'paid',
      });
      await refund({ amount: 250000 }).expect(200);
      expect(await ctx.db.transactionRefundRequest.count()).toBe(1);
      expect(await seenEverywhere()).toEqual({
        pending: 250000,
        asked: true,
        refunded: 0,
        status: 'paid',
      });

      await notify(await referenceOf(), 'refund.processed', 801, 250000).expect(
        200,
      );
      expect(await seenEverywhere()).toEqual({
        pending: 0,
        asked: false,
        refunded: 250000,
        status: 'paid',
      });
      const request = await ctx.db.transactionRefundRequest.findFirstOrThrow();
      expect(request).toMatchObject({
        resolution: 'confirmed',
        amount: 250000,
        requestedByUserId: admin.userId,
      });
      expect(request.resolvedAt).not.toBeNull();
    });

    it('counts against what is left, so a second admin cannot ask for more than remains', async () => {
      await refund({ amount: 250000 }).expect(200);
      await ctx.redis.flushdb(); // the one-minute double-click lock is not what stops this
      admin = await signInAsAdmin(ctx, '+2348010000001');

      const tooMuch = await refund({ amount: 350001 }).expect(422);
      expect(tooMuch.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        field: 'amount',
      });
      const rest = await refund().expect(200);
      expect(rest.body.data).toMatchObject({ amount: 350000, partial: false });
      expect(rest.body.data.purchase).toMatchObject({
        refundPendingAmount: 600000,
      });

      // Everything is waiting now.
      await ctx.redis.flushdb();
      admin = await signInAsAdmin(ctx, '+2348010000001');
      const waiting = await refund().expect(409);
      expect(waiting.body.code).toBe('REFUND_IN_PROGRESS');
      expect(waiting.body.message).toContain('already waiting for Paystack');
      expect(waiting.body.message).toContain('NGN 6000.00');
      expect(paystack.refunds).toHaveLength(2);
    });

    it('closes the request that matches, and all of them once the payment is refunded in full', async () => {
      await refund({ amount: 100000 }).expect(200);
      await ctx.redis.flushdb();
      admin = await signInAsAdmin(ctx, '+2348010000001');
      await refund({ amount: 200000 }).expect(200);
      const reference = await referenceOf();

      // Confirming the 200000 one leaves the 100000 one waiting.
      await notify(reference, 'refund.processed', 802, 200000).expect(200);
      expect(await seenEverywhere()).toMatchObject({
        pending: 100000,
        refunded: 200000,
      });
      // A refund made in the provider's own dashboard resolves nothing of ours.
      await notify(reference, 'refund.processed', 803, 5000).expect(200);
      expect(await seenEverywhere()).toMatchObject({
        pending: 100000,
        refunded: 205000,
      });
      // Reaching the price settles whatever is left waiting.
      await notify(reference, 'refund.processed', 804, 395000).expect(200);
      expect(await seenEverywhere()).toEqual({
        pending: 0,
        asked: false,
        refunded: 600000,
        status: 'refunded',
      });
      expect(
        await ctx.db.transactionRefundRequest.count({
          where: { resolvedAt: null },
        }),
      ).toBe(0);
    });

    it('stops counting after a week, so a request nobody answered does not block the payment for ever', async () => {
      await refund().expect(200);
      expect((await seenEverywhere()).pending).toBe(600000);
      await ctx.db.transactionRefundRequest.updateMany({
        data: { createdAt: new Date(Date.now() - 8 * 86_400_000) },
      });
      expect(await seenEverywhere()).toMatchObject({
        pending: 0,
        asked: false,
      });
      await ctx.redis.flushdb();
      admin = await signInAsAdmin(ctx, '+2348010000001');
      await refund().expect(200);
      expect(paystack.refunds).toHaveLength(2);
      expect((await seenEverywhere()).pending).toBe(600000);
    });

    it('frees the amount when the provider says the refund failed', async () => {
      await refund().expect(200);
      expect((await seenEverywhere()).pending).toBe(600000);
      await notify(await referenceOf(), 'refund.failed', 805, 600000).expect(
        200,
      );
      expect(await seenEverywhere()).toMatchObject({
        pending: 0,
        refunded: 0,
        status: 'paid',
      });
      expect(
        await ctx.db.transactionRefundRequest.findFirstOrThrow(),
      ).toMatchObject({ resolution: 'failed' });
      await ctx.redis.flushdb();
      admin = await signInAsAdmin(ctx, '+2348010000001');
      await refund().expect(200);
    });

    it('is settled when an admin locks the purchase another way', async () => {
      await refund().expect(200);
      await ctx
        .http()
        .post(
          `/api/v1/admin/weddings/${weddingId}/keepsake-purchases/${purchaseId}/refund`,
        )
        .set(admin.auth)
        .expect(200);
      expect(await seenEverywhere()).toMatchObject({
        pending: 0,
        asked: false,
        status: 'refunded',
      });
      expect(
        await ctx.db.transactionRefundRequest.findFirstOrThrow(),
      ).toMatchObject({ resolution: 'superseded' });
    });
  });

  it('says so when the provider cannot be reached, and sends nothing', async () => {
    paystack.failing = true;
    const res = await refund().expect(503);
    expect(res.body.code).toBe('PAYMENTS_UNAVAILABLE');
    paystack.failing = false;
    await refund().expect(200);
  });

  it('refuses gifts, store purchases and payments that are not paid', async () => {
    for (const [data, grant] of [
      [{}, true],
      [{ provider: 'apple' as const }, false],
      [{ status: 'pending' as const }, false],
      [{ status: 'refunded' as const }, false],
    ] as const) {
      const { id } = await makePurchase({ ...data }, grant);
      const res = await refund({}, id).expect(422);
      expect(res.body.code).toBe('NOT_REFUNDABLE_HERE');
    }
    expect(paystack.refunds).toEqual([]);
  });

  it('is for admins only, and 404s another wedding’s purchase', async () => {
    await ctx
      .http()
      .post(
        `/api/v1/admin/weddings/${weddingId}/keepsake-purchases/${purchaseId}/refund-payment`,
      )
      .set(owner.auth)
      .send({ confirm: 'REFUND', reason: 'Buyer asked for it' })
      .expect(403);
    await refund({}, '00000000-0000-4000-8000-000000000000').expect(404);
  });

  it('keeps the lock-only route for grants and says it moves no money', async () => {
    const res = await ctx
      .http()
      .post(
        `/api/v1/admin/weddings/${weddingId}/keepsake-purchases/${purchaseId}/refund`,
      )
      .set(admin.auth)
      .expect(200);
    expect(res.body.data.status).toBe('refunded');
    expect(res.body.data.refundedAt).not.toBeNull();
    expect(paystack.refunds).toEqual([]);
  });
});

describe('Paystack refund call', () => {
  const provider = new PaystackPaymentProvider('sk_test_abc');
  let fetchMock: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    fetchMock = vi.spyOn(globalThis, 'fetch');
  });
  afterEach(() => fetchMock.mockRestore());
  const reply = (status: number, body: Body) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  const request = {
    reference: 'ona_abc',
    amount: 250000,
    currency: 'NGN',
    reason: 'Buyer asked',
  };

  it('posts our reference, the amount in minor units and the reason', async () => {
    fetchMock.mockResolvedValueOnce(
      reply(200, { status: true, message: 'Refund has been queued' }),
    );
    await provider.refund(request);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.paystack.co/refund');
    expect(JSON.parse(init.body as string)).toEqual({
      transaction: 'ona_abc',
      amount: 250000,
      currency: 'NGN',
      merchant_note: 'Buyer asked',
    });
  });

  it('turns a 4xx into a refusal and anything else into an error', async () => {
    fetchMock.mockResolvedValueOnce(
      reply(400, {
        status: false,
        message: 'Transaction has been fully reversed',
      }),
    );
    await expect(provider.refund(request)).rejects.toThrow('fully reversed');
    fetchMock.mockResolvedValueOnce(reply(500, {}));
    await expect(provider.refund(request)).rejects.toThrow('500');
  });
});
