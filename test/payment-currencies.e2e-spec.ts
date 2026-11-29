import { PaymentProviders } from '../src/shared/payments/payment-providers';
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

/** A second provider, so routing has something to choose between. */
function fakeStripe() {
  return Object.assign(new StubPaymentProvider(), {
    name: 'stripe',
    currencies: ['USD', 'GBP', 'EUR'],
  }) as StubPaymentProvider;
}

describe('Choosing a payment provider per currency (e2e)', () => {
  let ctx: TestContext;
  let admin: SignedIn;
  let owner: SignedIn;
  let registry: PaymentProviders;
  let paystack: StubPaymentProvider;
  let stripe: StubPaymentProvider;

  const get = () =>
    ctx.http().get('/api/v1/admin/payments/currencies').set(admin.auth);
  const set = (body: Body) =>
    ctx
      .http()
      .put('/api/v1/admin/payments/currencies')
      .set(admin.auth)
      .send(body);
  const unset = (currency: string) =>
    ctx
      .http()
      .delete(`/api/v1/admin/payments/currencies/${currency}`)
      .set(admin.auth);
  const row = async (currency: string) =>
    ((await get().expect(200)).body.data.currencies as Body[]).find(
      (c) => c.currency === currency,
    );

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    registry = ctx.app.get(PaymentProviders);
    paystack = registry.byName('paystack') as StubPaymentProvider;
    stripe = fakeStripe();
    // Switch the second provider on for this test only.
    (registry as unknown as { providers: unknown[] }).providers.push(stripe);
    admin = await signInAsAdmin(ctx, '+2348010000001');
    owner = await signInWithPhone(ctx, '+2348012345678');
  });

  afterEach(async () => {
    (registry as unknown as { providers: unknown[] }).providers.pop();
    await ctx.app.close();
  });

  describe('the registry', () => {
    it('defaults to the first switched-on provider that can charge the currency', async () => {
      expect((await registry.forCurrency('NGN'))?.name).toBe('paystack');
      expect((await registry.forCurrency('USD'))?.name).toBe('paystack');
      expect((await registry.forCurrency('GBP'))?.name).toBe('stripe');
      expect(await registry.forCurrency('JPY')).toBeNull();
      expect(await registry.canCharge('gbp')).toBe(true);
    });

    it('follows an admin’s choice', async () => {
      await set({ currency: 'USD', provider: 'stripe' }).expect(200);
      expect((await registry.forCurrency('USD'))?.name).toBe('stripe');
      expect((await registry.forCurrency('NGN'))?.name).toBe('paystack');
    });

    it('never moves the money elsewhere when the chosen provider is switched off', async () => {
      await set({ currency: 'USD', provider: 'stripe' }).expect(200);
      (registry as unknown as { providers: unknown[] }).providers.pop();
      expect(await registry.forCurrency('USD')).toBeNull();
      expect(await registry.canCharge('USD')).toBe(false);
      (registry as unknown as { providers: unknown[] }).providers.push(stripe);
    });
  });

  describe('the admin routes', () => {
    it('lists the providers and every currency with who takes it', async () => {
      await ctx.db.keepsakePrice.deleteMany({ where: { currency: 'JPY' } });
      await ctx.db.keepsakePrice.create({
        data: { design: 'heirloom', currency: 'JPY', amount: 1000 },
      });
      const res = await get().expect(200);
      expect(res.body.data.providers).toEqual([
        expect.objectContaining({ provider: 'paystack' }),
        expect.objectContaining({ provider: 'stripe' }),
      ]);
      expect(await row('NGN')).toEqual({
        currency: 'NGN',
        provider: 'paystack',
        chosen: null,
        source: 'default',
      });
      expect(await row('GBP')).toMatchObject({ provider: 'stripe' });
      expect(await row('JPY')).toEqual({
        currency: 'JPY',
        provider: null,
        chosen: null,
        source: 'none',
      });
    });

    it('still says what was chosen when its provider has been switched off', async () => {
      await set({ currency: 'USD', provider: 'stripe' }).expect(200);
      (registry as unknown as { providers: unknown[] }).providers.pop();
      expect(await row('USD')).toEqual({
        currency: 'USD',
        provider: null,
        chosen: 'stripe',
        source: 'none',
      });
      (registry as unknown as { providers: unknown[] }).providers.push(stripe);
    });

    it('sets a choice, shows it as the admin’s, and goes back to the default', async () => {
      const res = await set({ currency: 'USD', provider: 'stripe' }).expect(
        200,
      );
      expect(
        (res.body.data.currencies as Body[]).find((c) => c.currency === 'USD'),
      ).toEqual({
        currency: 'USD',
        provider: 'stripe',
        chosen: 'stripe',
        source: 'admin',
      });
      await set({ currency: 'USD', provider: 'paystack' }).expect(200);
      expect(await row('USD')).toMatchObject({ provider: 'paystack' });

      await unset('USD').expect(204);
      expect(await row('USD')).toMatchObject({ source: 'default' });
      await unset('USD').expect(204);
    });

    it('refuses a provider that is not switched on, or cannot charge the currency', async () => {
      (registry as unknown as { providers: unknown[] }).providers.pop();
      const off = await set({ currency: 'USD', provider: 'stripe' }).expect(
        422,
      );
      expect(off.body).toMatchObject({
        code: 'PROVIDER_NOT_CONFIGURED',
        field: 'provider',
      });
      (registry as unknown as { providers: unknown[] }).providers.push(stripe);

      const cannot = await set({ currency: 'NGN', provider: 'stripe' }).expect(
        422,
      );
      expect(cannot.body).toMatchObject({
        code: 'PROVIDER_CURRENCY_UNSUPPORTED',
        field: 'currency',
      });
      await set({ currency: 'usd', provider: 'stripe' }).expect(422);
      await set({ currency: 'USD', provider: 'flutterwave' }).expect(422);
      expect(await ctx.db.paymentCurrency.count()).toBe(0);
    });

    it('audit-logs changes, and is for admins only', async () => {
      await set({ currency: 'USD', provider: 'stripe' }).expect(200);
      await set({ currency: 'USD', provider: 'paystack' }).expect(200);
      await unset('USD').expect(204);
      const logs = await ctx
        .http()
        .get(
          '/api/v1/admin/audit-logs?action=admin&operation=payment_currency.set',
        )
        .set(admin.auth)
        .expect(200);
      // Newest first: the change to Paystack came from Stripe, the first had no choice.
      expect(logs.body.data[0].meta).toMatchObject({
        currency: 'USD',
        provider: 'paystack',
        from: 'stripe',
      });
      expect(logs.body.data[1].meta).toMatchObject({
        provider: 'stripe',
        from: null,
      });
      await ctx
        .http()
        .get(
          '/api/v1/admin/audit-logs?action=admin&operation=payment_currency.removed',
        )
        .set(admin.auth)
        .expect(200)
        .expect((res) => {
          expect(res.body.data).toHaveLength(1);
          expect(res.body.data[0].meta).toMatchObject({
            currency: 'USD',
            from: 'paystack',
          });
        });

      await ctx
        .http()
        .get('/api/v1/admin/payments/currencies')
        .set(owner.auth)
        .expect(403);
      await ctx
        .http()
        .put('/api/v1/admin/payments/currencies')
        .set(owner.auth)
        .send({ currency: 'USD', provider: 'stripe' })
        .expect(403);
    });
  });

  describe('checkouts', () => {
    let weddingId: string;
    const checkout = () =>
      ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/keepsakes/checkout`)
        .set(owner.auth)
        .send({ design: 'heirloom' });

    beforeEach(async () => {
      weddingId = (
        await ctx
          .http()
          .post('/api/v1/weddings')
          .set(owner.auth)
          .send({
            nameA: 'Tolu',
            nameB: 'Marco',
            timezone: 'Europe/London',
            currency: 'USD',
            events: [{ kind: 'traditional', date: '2027-06-11' }],
          })
          .expect(201)
      ).body.data.id;
      await ctx.db.keepsakePrice.deleteMany();
      await ctx.db.keepsakePrice.create({
        data: { design: 'heirloom', currency: 'USD', amount: 1000 },
      });
    });

    it('uses the chosen provider, and records it on the purchase', async () => {
      await set({ currency: 'USD', provider: 'stripe' }).expect(200);
      const res = await checkout().expect(201);
      expect(stripe.checkouts).toHaveLength(1);
      expect(paystack.checkouts).toHaveLength(0);
      const purchase = await ctx.db.paymentTransaction.findUniqueOrThrow({
        where: { reference: res.body.data.reference },
      });
      expect(purchase.provider).toBe('stripe');
    });

    it('finishes a payment with the provider it began with, even after the choice changes', async () => {
      await set({ currency: 'USD', provider: 'stripe' }).expect(200);
      const { reference } = (await checkout().expect(201)).body.data;
      stripe.outcomes.set(reference, {
        status: 'success',
        amount: 1000,
        currency: 'USD',
      });
      // The admin switches USD back to Paystack while the buyer is paying.
      await set({ currency: 'USD', provider: 'paystack' }).expect(200);

      const res = await ctx
        .http()
        .post(
          `/api/v1/weddings/${weddingId}/keepsakes/checkout/${reference}/verify`,
        )
        .set(owner.auth)
        .expect(200);
      expect(res.body.data).toMatchObject({ status: 'paid', unlocked: true });
      expect(stripe.verifies.get(reference)).toBe(1);
      expect(paystack.verifies.get(reference)).toBeUndefined();
    });

    it('says checkout is unavailable when nobody can charge the currency', async () => {
      await ctx.db.wedding.update({
        where: { id: weddingId },
        data: { currency: 'JPY' },
      });
      await ctx.db.keepsakePrice.deleteMany({ where: { currency: 'JPY' } });
      await ctx.db.keepsakePrice.create({
        data: { design: 'heirloom', currency: 'JPY', amount: 1000 },
      });
      const entitlement = await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}/keepsakes/entitlement`)
        .set(owner.auth)
        .expect(200);
      expect(entitlement.body.data.checkoutAvailable).toBe(false);
      const res = await checkout().expect(422);
      expect(res.body.code).toBe('CHECKOUT_CURRENCY_UNSUPPORTED');
    });
  });
});
