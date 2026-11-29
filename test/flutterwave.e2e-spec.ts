import { FlutterwavePaymentProvider } from '../src/shared/payments/flutterwave-payment.provider';
import { CheckoutRejected } from '../src/shared/payments/payment-provider';
import { PaymentProviders } from '../src/shared/payments/payment-providers';
import {
  clearDatabase,
  createTestApp,
  signInAsAdmin,
  signInWithPhone,
  type SignedIn,
  type TestContext,
} from './support/test-app';

type Body = Record<string, any>;

const SECRET = 'FLWSECK_TEST-abcdef0123456789-X';
const HASH = 'a-long-random-secret-hash-0123456789';

const reply = (status: number, body: Body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

describe('Flutterwave (v3 hosted checkout)', () => {
  const provider = new FlutterwavePaymentProvider(SECRET, HASH);
  let fetchMock: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    fetchMock = vi.spyOn(globalThis, 'fetch');
  });
  afterEach(() => {
    fetchMock.mockRestore();
  });

  const lastCall = () => {
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    return {
      url,
      init,
      body: init.body ? (JSON.parse(init.body as string) as Body) : null,
    };
  };

  describe('checkout', () => {
    const request = {
      reference: 'ona_abc123',
      email: 'buyer@example.com',
      amount: 1050,
      currency: 'USD',
      returnUrl: 'https://app.ona.test/weddings/1/keepsakes',
      metadata: { weddingId: 'w1' },
    };

    it('sends the amount in major units, our reference, and a return address that carries it', async () => {
      fetchMock.mockResolvedValueOnce(
        reply(200, {
          status: 'success',
          message: 'Hosted Link',
          data: { link: 'https://checkout.flutterwave.com/v3/hosted/pay/x' },
        }),
      );
      const checkout = await provider.createCheckout(request);
      expect(checkout.checkoutUrl).toBe(
        'https://checkout.flutterwave.com/v3/hosted/pay/x',
      );
      const { url, init, body } = lastCall();
      expect(url).toBe('https://api.flutterwave.com/v3/payments');
      expect((init.headers as Record<string, string>).authorization).toBe(
        `Bearer ${SECRET}`,
      );
      expect(body).toMatchObject({
        tx_ref: 'ona_abc123',
        amount: '10.50',
        currency: 'USD',
        customer: { email: 'buyer@example.com' },
        meta: { weddingId: 'w1' },
      });
      expect(new URL(body!.redirect_url).searchParams.get('reference')).toBe(
        'ona_abc123',
      );
    });

    it('converts zero-decimal currencies without decimals', async () => {
      fetchMock.mockResolvedValueOnce(
        reply(200, { status: 'success', data: { link: 'https://x.test/p' } }),
      );
      await provider.createCheckout({
        ...request,
        amount: 5000,
        currency: 'UGX',
      });
      expect(lastCall().body!.amount).toBe('5000');
    });

    it('says when the account cannot charge the currency, and when it just fails', async () => {
      fetchMock.mockResolvedValueOnce(
        reply(400, { status: 'error', message: 'Currency GBP is not enabled' }),
      );
      await expect(provider.createCheckout(request)).rejects.toMatchObject({
        reason: 'currency',
      });
      fetchMock.mockResolvedValueOnce(
        reply(400, { status: 'error', message: 'Invalid email' }),
      );
      const other = provider.createCheckout(request);
      await expect(other).rejects.toBeInstanceOf(CheckoutRejected);
      await expect(other).rejects.toMatchObject({ reason: 'other' });
      fetchMock.mockResolvedValueOnce(reply(503, {}));
      await expect(provider.createCheckout(request)).rejects.not.toBeInstanceOf(
        CheckoutRejected,
      );
    });
  });

  describe('verify', () => {
    const verified = (data: Body) =>
      reply(200, { status: 'success', message: 'ok', data });

    it('reads a paid transaction: what was asked, and what the buyer paid', async () => {
      fetchMock.mockResolvedValueOnce(
        verified({
          status: 'successful',
          tx_ref: 'ona_abc',
          flw_ref: 'FLW-REF-1',
          amount: 10,
          charged_amount: 10.35,
          currency: 'usd',
        }),
      );
      expect(await provider.verify('ona_abc')).toEqual({
        status: 'success',
        amount: 1035,
        requestedAmount: 1000,
        currency: 'USD',
        paymentProviderRef: 'FLW-REF-1',
      });
      expect(lastCall().url).toBe(
        'https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=ona_abc',
      );
    });

    it('treats an unknown reference (a 400) as not started, not as a failure', async () => {
      fetchMock.mockResolvedValueOnce(
        reply(400, {
          status: 'error',
          message: 'No transaction was found for this transaction reference',
          data: null,
        }),
      );
      expect(await provider.verify('ona_none')).toEqual({ status: 'pending' });
    });

    it('maps failed, cancelled and pending, and throws when it cannot answer', async () => {
      fetchMock.mockResolvedValueOnce(
        verified({ status: 'failed', tx_ref: 'r' }),
      );
      expect(await provider.verify('r')).toEqual({ status: 'failed' });
      fetchMock.mockResolvedValueOnce(
        verified({ status: 'cancelled', tx_ref: 'r' }),
      );
      expect(await provider.verify('r')).toEqual({ status: 'abandoned' });
      fetchMock.mockResolvedValueOnce(
        verified({ status: 'pending', tx_ref: 'r' }),
      );
      expect(await provider.verify('r')).toEqual({ status: 'pending' });
      fetchMock.mockResolvedValueOnce(reply(500, {}));
      await expect(provider.verify('r')).rejects.toThrow('500');
      fetchMock.mockResolvedValueOnce(reply(400, { message: 'Bad key' }));
      await expect(provider.verify('r')).rejects.toThrow('400');
    });

    it('refuses an answer for another reference, or an amount it cannot read exactly', async () => {
      fetchMock.mockResolvedValueOnce(
        verified({
          status: 'successful',
          tx_ref: 'someone_else',
          amount: 10,
          currency: 'USD',
        }),
      );
      await expect(provider.verify('ona_abc')).rejects.toThrow('another');
      fetchMock.mockResolvedValueOnce(
        verified({
          status: 'successful',
          tx_ref: 'ona_abc',
          amount: 10.005,
          currency: 'USD',
        }),
      );
      await expect(provider.verify('ona_abc')).rejects.toThrow('amount');
    });
  });

  describe('refund notifications', () => {
    // The notification, as Flutterwave sends it (a live one, 24 Nov 2026).
    const refund = (body: Body = {}) => ({
      id: 4886066,
      AmountRefunded: 8,
      status: 'completed-bank-transfer',
      FlwRef: 'FLW-REF-1',
      TransactionId: 2055859434,
      ...body,
    });
    // What GET /v3/refunds/{id} answers: no wrapper, snake_case.
    const answer = (data: Body = {}) =>
      reply(200, {
        id: 4886066,
        amount_refunded: 8,
        status: 'completed-bank-transfer',
        flw_ref: 'FLW-REF-1',
        transaction_id: 2055859434,
        ...data,
      });

    it('asks Flutterwave about the refund and finds the payment by its own reference', async () => {
      fetchMock.mockResolvedValueOnce(answer());
      expect(await provider.readEvent(refund())).toEqual({
        kind: 'refunded',
        paymentProviderRef: 'FLW-REF-1',
        providerRefundId: '4886066',
        amount: null,
        amountMajor: 8,
      });
      expect(lastCall().url).toBe(
        'https://api.flutterwave.com/v3/refunds/4886066',
      );
    });

    it('believes Flutterwave’s answer, never the notification’s body', async () => {
      fetchMock.mockResolvedValueOnce(
        answer({ amount_refunded: 3, flw_ref: 'FLW-REF-2' }),
      );
      expect(
        await provider.readEvent(
          refund({ AmountRefunded: 999, FlwRef: 'someone-elses' }),
        ),
      ).toMatchObject({ paymentProviderRef: 'FLW-REF-2', amountMajor: 3 });
      // A forged "completed" is ignored when Flutterwave says it is not.
      fetchMock.mockResolvedValueOnce(answer({ status: 'processing' }));
      expect(await provider.readEvent(refund())).toEqual({ kind: 'ignored' });
    });

    it('reads a wrapped answer too', async () => {
      fetchMock.mockResolvedValueOnce(
        reply(200, {
          status: 'success',
          data: { status: 'completed', amount_refunded: 8, flw_ref: 'F' },
        }),
      );
      expect(await provider.readEvent(refund())).toMatchObject({
        paymentProviderRef: 'F',
      });
    });

    it('reports a refund Flutterwave refused, so the amount is free to ask for again', async () => {
      fetchMock.mockResolvedValueOnce(answer({ status: 'failed' }));
      expect(await provider.readEvent(refund())).toEqual({
        kind: 'refund_failed',
        paymentProviderRef: 'FLW-REF-1',
        amount: null,
        amountMajor: 8,
      });
    });

    it('waits out refunds that are not through', async () => {
      for (const status of ['processing', 'pending-bank-transfer']) {
        fetchMock.mockResolvedValueOnce(answer({ status }));
        expect(await provider.readEvent(refund())).toEqual({ kind: 'ignored' });
      }
    });

    it('never builds an address from a refund id that is not digits', async () => {
      fetchMock.mockClear();
      for (const id of ['1/../../x', undefined]) {
        expect(await provider.readEvent(refund({ id }))).toEqual({
          kind: 'ignored',
        });
      }
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('ignores a refund Flutterwave does not know, and throws when it cannot answer, so the notification is retried', async () => {
      fetchMock.mockResolvedValueOnce(
        reply(400, { status: 'error', message: 'Error: Refund Id Not Found' }),
      );
      expect(await provider.readEvent(refund())).toEqual({ kind: 'ignored' });
      fetchMock.mockResolvedValueOnce(reply(500, {}));
      await expect(provider.readEvent(refund())).rejects.toThrow('500');
    });
  });

  describe('asking for a refund', () => {
    const request = {
      reference: 'ona_abc',
      amount: 800,
      currency: 'GBP',
      reason: 'Buyer asked for it',
    };
    const found = (data: Body = {}) =>
      reply(200, {
        status: 'success',
        data: { id: 2122032284, status: 'successful', ...data },
      });

    it('finds the payment by our reference, then refunds the price in major units', async () => {
      fetchMock
        .mockResolvedValueOnce(found())
        .mockResolvedValueOnce(reply(200, { status: 'success', data: {} }));
      await provider.refund(request);
      const [lookup, refund] = fetchMock.mock.calls as [string, RequestInit][];
      expect(lookup[0]).toBe(
        'https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=ona_abc',
      );
      expect(refund[0]).toBe(
        'https://api.flutterwave.com/v3/transactions/2122032284/refund',
      );
      expect(JSON.parse(refund[1].body as string)).toEqual({
        amount: 8,
        comments: 'Buyer asked for it',
      });
    });

    it('sends a zero-decimal amount whole', async () => {
      fetchMock
        .mockResolvedValueOnce(found())
        .mockResolvedValueOnce(reply(200, { status: 'success' }));
      await provider.refund({ ...request, amount: 1500, currency: 'UGX' });
      const body = JSON.parse(
        (fetchMock.mock.calls[1][1] as RequestInit).body as string,
      );
      expect(body.amount).toBe(1500);
    });

    it('refuses when there is no completed payment, or Flutterwave says no', async () => {
      fetchMock.mockResolvedValueOnce(
        reply(400, { status: 'error', message: 'No transaction was found' }),
      );
      await expect(provider.refund(request)).rejects.toThrow('no completed');
      fetchMock.mockResolvedValueOnce(found({ status: 'failed' }));
      await expect(provider.refund(request)).rejects.toThrow('no completed');
      fetchMock
        .mockResolvedValueOnce(found())
        .mockResolvedValueOnce(
          reply(400, { status: 'error', message: 'Amount too large' }),
        );
      await expect(provider.refund(request)).rejects.toThrow(
        'Amount too large',
      );
    });

    it('throws a plain error when Flutterwave cannot be reached, so nothing is claimed sent', async () => {
      fetchMock.mockResolvedValueOnce(reply(500, {}));
      await expect(provider.refund(request)).rejects.toThrow('500');
      fetchMock
        .mockResolvedValueOnce(found())
        .mockResolvedValueOnce(reply(502, {}));
      await expect(provider.refund(request)).rejects.toThrow('502');
    });
  });

  describe('notifications', () => {
    it('is genuine only with the secret hash we set', () => {
      expect(provider.isGenuine(Buffer.from('{}'), HASH)).toBe(true);
      expect(provider.isGenuine(Buffer.from('{}'), 'nope')).toBe(false);
      expect(provider.isGenuine(Buffer.from('{}'), undefined)).toBe(false);
      expect(provider.isGenuine(Buffer.from('{}'), `${HASH}x`)).toBe(false);
    });

    it('reads a successful charge, and ignores everything else', async () => {
      expect(
        await provider.readEvent({
          event: 'charge.completed',
          data: { tx_ref: 'ona_abc', status: 'successful' },
        }),
      ).toEqual({ kind: 'paid', reference: 'ona_abc' });
      for (const body of [
        { event: 'charge.completed', data: { tx_ref: 'r', status: 'failed' } },
        { event: 'transfer.completed', data: { tx_ref: 'r' } },
        {},
      ]) {
        expect(await provider.readEvent(body)).toEqual({ kind: 'ignored' });
      }
    });
  });
});

describe('Flutterwave through the registry (e2e)', () => {
  let ctx: TestContext;
  let owner: SignedIn;
  let admin: SignedIn;
  let registry: PaymentProviders;
  let providers: unknown[];
  let weddingId: string;
  let fetchMock: ReturnType<typeof vi.spyOn>;

  const flutterwave = new FlutterwavePaymentProvider(SECRET, HASH);

  const checkout = () =>
    ctx
      .http()
      .post(`/api/v1/weddings/${weddingId}/keepsakes/checkout`)
      .set(owner.auth)
      .send({ design: 'heirloom' });

  const webhook = (event: Body, hash: string | null = HASH) => {
    const req = ctx
      .http()
      .post('/api/v1/payments/flutterwave/webhook')
      .set('content-type', 'application/json');
    if (hash !== null) req.set('verif-hash', hash);
    return req.send(JSON.stringify(event));
  };

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    registry = ctx.app.get(PaymentProviders);
    providers = (registry as unknown as { providers: unknown[] }).providers;
    providers.push(flutterwave);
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
          timezone: 'Europe/London',
          currency: 'GBP',
          events: [{ kind: 'traditional', date: '2027-06-11' }],
        })
        .expect(201)
    ).body.data.id;
    await ctx.db.keepsakePrice.deleteMany({ where: { currency: 'GBP' } });
    await ctx.db.keepsakePrice.create({
      data: { design: 'heirloom', currency: 'GBP', amount: 800 },
    });
    fetchMock = vi.spyOn(globalThis, 'fetch');
  });

  afterEach(async () => {
    fetchMock.mockRestore();
    providers.pop();
    await ctx.app.close();
  });

  const unlocked = async () => {
    const res = await ctx
      .http()
      .get(`/api/v1/weddings/${weddingId}/keepsakes/entitlement`)
      .set(owner.auth)
      .expect(200);
    return (res.body.data.designs as Body[]).find(
      (d) => d.design === 'heirloom',
    )!.unlocked as boolean;
  };

  it('takes GBP by default (Paystack can’t), records it, and unlocks through verify', async () => {
    fetchMock.mockResolvedValueOnce(
      reply(200, { status: 'success', data: { link: 'https://flw.test/pay' } }),
    );
    const res = await checkout().expect(201);
    expect(res.body.data).toMatchObject({
      amount: 800,
      currency: 'GBP',
      checkoutUrl: 'https://flw.test/pay',
    });
    const reference = res.body.data.reference as string;
    expect(
      (
        await ctx.db.paymentTransaction.findUniqueOrThrow({
          where: { reference },
        })
      ).provider,
    ).toBe('flutterwave');

    // Not paid until Flutterwave says so, for the right amount and currency.
    fetchMock.mockResolvedValueOnce(
      reply(200, {
        status: 'success',
        data: {
          status: 'successful',
          tx_ref: reference,
          amount: 5,
          charged_amount: 5,
          currency: 'GBP',
        },
      }),
    );
    await ctx
      .http()
      .post(
        `/api/v1/weddings/${weddingId}/keepsakes/checkout/${reference}/verify`,
      )
      .set(owner.auth)
      .expect(200)
      .expect((r) => expect(r.body.data.unlocked).toBe(false));

    fetchMock.mockResolvedValueOnce(
      reply(200, {
        status: 'success',
        data: {
          status: 'successful',
          tx_ref: reference,
          amount: 8,
          charged_amount: 8.2,
          currency: 'GBP',
        },
      }),
    );
    await ctx
      .http()
      .post(
        `/api/v1/weddings/${weddingId}/keepsakes/checkout/${reference}/verify`,
      )
      .set(owner.auth)
      .expect(200)
      .expect((r) => expect(r.body.data.unlocked).toBe(true));
  });

  it('refuses a charge for the wrong asked price even when the buyer paid more', async () => {
    fetchMock.mockResolvedValueOnce(
      reply(200, { status: 'success', data: { link: 'https://flw.test/pay' } }),
    );
    const { reference } = (await checkout().expect(201)).body.data;
    fetchMock.mockResolvedValueOnce(
      reply(200, {
        status: 'success',
        data: {
          status: 'successful',
          tx_ref: reference,
          amount: 1,
          charged_amount: 20,
          currency: 'GBP',
        },
      }),
    );
    expect(await unlocked()).toBe(false);
  });

  it('settles from a webhook by asking Flutterwave, not by believing it', async () => {
    fetchMock.mockResolvedValueOnce(
      reply(200, { status: 'success', data: { link: 'https://flw.test/pay' } }),
    );
    const { reference } = (await checkout().expect(201)).body.data;
    const paid = {
      event: 'charge.completed',
      data: { tx_ref: reference, status: 'successful' },
    };

    // Wrong or missing hash: refused, and Flutterwave isn't asked.
    fetchMock.mockClear();
    await webhook(paid, 'wrong').expect(401);
    await webhook(paid, null).expect(401);
    expect(fetchMock).not.toHaveBeenCalled();

    // Right hash, but Flutterwave says it isn't paid: nothing unlocks.
    fetchMock.mockResolvedValueOnce(
      reply(200, {
        status: 'success',
        data: { status: 'pending', tx_ref: reference },
      }),
    );
    await webhook(paid).expect(200);
    expect(await unlocked()).toBe(false);

    // Right hash, and Flutterwave confirms: unlocks, once however often sent.
    fetchMock.mockResolvedValue(
      reply(200, {
        status: 'success',
        data: {
          status: 'successful',
          tx_ref: reference,
          amount: 8,
          charged_amount: 8,
          currency: 'GBP',
        },
      }),
    );
    await webhook(paid).expect(200);
    await webhook(paid).expect(200);
    expect(await unlocked()).toBe(true);
    await webhook({ event: 'transfer.completed', data: {} }).expect(200);
  });

  it('locks the design again on a full refund, and not on a partial one', async () => {
    fetchMock.mockResolvedValueOnce(
      reply(200, { status: 'success', data: { link: 'https://flw.test/pay' } }),
    );
    const { reference } = (await checkout().expect(201)).body.data;
    const verifiedPaid = reply(200, {
      status: 'success',
      data: {
        status: 'successful',
        tx_ref: reference,
        flw_ref: 'FLW-REF-1',
        amount: 8,
        charged_amount: 8,
        currency: 'GBP',
      },
    });
    fetchMock.mockResolvedValueOnce(verifiedPaid);
    await webhook({
      event: 'charge.completed',
      data: { tx_ref: reference, status: 'successful' },
    }).expect(200);
    expect(await unlocked()).toBe(true);

    // Settling saved Flutterwave's own id for the payment.
    expect(
      (
        await ctx.db.paymentTransaction.findUniqueOrThrow({
          where: { reference },
        })
      ).providerRef,
    ).toBe('FLW-REF-1');

    // The notification only names the refund; Flutterwave says what it was.
    const notification = (id: number) => ({
      id,
      status: 'completed-bank-transfer',
    });
    const answers = new Map<number, Body>();
    fetchMock.mockImplementation((url: string | URL | Request) => {
      const id = Number(String(url).split('/v3/refunds/')[1]);
      return Promise.resolve(
        reply(200, {
          id,
          flw_ref: 'FLW-REF-1',
          transaction_id: 2055859434,
          ...answers.get(id),
        }),
      );
    });
    const state = () =>
      ctx.db.paymentTransaction.findUniqueOrThrow({
        where: { reference },
        include: { refunds: true },
      });

    // Wrong hash: refused. Not through yet: waits, and counts nothing.
    await webhook(notification(1), 'wrong').expect(401);
    answers.set(1, { amount_refunded: 3, status: 'processing' });
    await webhook(notification(1)).expect(200);
    expect((await state()).refunds).toHaveLength(0);

    // A part-refund is counted once, however often it's announced.
    answers.set(1, { amount_refunded: 3, status: 'completed-bank-transfer' });
    await webhook(notification(1)).expect(200);
    await webhook(notification(1)).expect(200);
    expect((await state()).refunds.map((r) => r.amount)).toEqual([300]);
    expect(await unlocked()).toBe(true);

    // A payment we have no record of changes nothing.
    answers.set(2, {
      amount_refunded: 8,
      status: 'completed-bank-transfer',
      flw_ref: 'FLW-UNKNOWN',
    });
    await webhook(notification(2)).expect(200);
    expect(await unlocked()).toBe(true);

    // Another part-refund brings the total to the price: locked, and safe to repeat.
    answers.set(3, { amount_refunded: 5, status: 'completed-bank-transfer' });
    await webhook(notification(3)).expect(200);
    await webhook(notification(3)).expect(200);
    expect(await unlocked()).toBe(false);
    const refunded = await state();
    expect(refunded.status).toBe('refunded');
    expect(refunded.refundedAt).not.toBeNull();
    expect(refunded.refunds.map((r) => r.amount).sort()).toEqual([300, 500]);
  });

  it('is chosen by an admin, and its currencies show in the admin list', async () => {
    const list = await ctx
      .http()
      .get('/api/v1/admin/payments/currencies')
      .set(admin.auth)
      .expect(200);
    expect(
      (list.body.data.providers as Body[]).map((p) => p.provider),
    ).toContain('flutterwave');
    const gbp = (list.body.data.currencies as Body[]).find(
      (c) => c.currency === 'GBP',
    );
    expect(gbp).toMatchObject({ provider: 'flutterwave', source: 'default' });

    // Flutterwave can charge NGN too, but Paystack stays the default there.
    const ngn = (list.body.data.currencies as Body[]).find(
      (c) => c.currency === 'NGN',
    );
    expect(ngn).toMatchObject({ provider: 'paystack', source: 'default' });
    await ctx
      .http()
      .put('/api/v1/admin/payments/currencies')
      .set(admin.auth)
      .send({ currency: 'KES', provider: 'flutterwave' })
      .expect(200);
    expect((await registry.forCurrency('KES'))?.name).toBe('flutterwave');
    await ctx
      .http()
      .put('/api/v1/admin/payments/currencies')
      .set(admin.auth)
      .send({ currency: 'NGN', provider: 'flutterwave' })
      .expect(200);
  });
});
