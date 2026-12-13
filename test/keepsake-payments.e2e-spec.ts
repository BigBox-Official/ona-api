import { EmailService } from '../src/shared/email/email.service';
import { LoggerService } from '../src/shared/logger/logger.service';
import { PaymentProviders } from '../src/shared/payments/payment-providers';
import { StubPaymentProvider } from '../src/shared/payments/stub-payment.provider';
import { StoreReceiptVerifier } from '../src/shared/payments/store-receipt-verifier';
import type { StubStoreReceiptVerifier } from '../src/shared/payments/stub-store-receipt.verifier';
import { KeepsakePurchasesService } from '../src/domains/public/keepsakes/keepsake-purchases.service';
import {
  clearDatabase,
  createTestApp,
  signInAs,
  type SignedIn,
  type TestContext,
} from './support/test-app';

const OWNER_PHONE = '+2348012345678';
const STRANGER_PHONE = '+2348087654321';
const HELPER_PHONE = '+2348011112222';

type Body = Record<string, any>;

describe('Paying for keepsake designs (e2e)', () => {
  let ctx: TestContext;
  let owner: SignedIn;
  let weddingId: string;
  let paystack: StubPaymentProvider;
  let stores: StubStoreReceiptVerifier;

  const price = (design: string, currency: string, amount: number) =>
    ctx.db.keepsakePrice.upsert({
      where: { design_currency: { design: design as any, currency } },
      create: { design: design as any, currency, amount },
      update: { amount },
    });

  const newWedding = async (as: SignedIn, currency?: string) =>
    (
      await ctx
        .http()
        .post('/api/v1/weddings')
        .set(as.auth)
        .send({
          nameA: 'Tolu',
          nameB: 'Marco',
          timezone: 'Africa/Lagos',
          ...(currency && { currency }),
          events: [{ kind: 'traditional', date: '2027-06-11' }],
        })
        .expect(201)
    ).body.data.id as string;

  const checkout = (body: Body = { design: 'heirloom' }, id = weddingId) =>
    ctx
      .http()
      .post(`/api/v1/weddings/${id}/keepsakes/checkout`)
      .set(owner.auth)
      .send(body);

  const verify = (reference: string, id = weddingId, as = owner) =>
    ctx
      .http()
      .post(`/api/v1/weddings/${id}/keepsakes/checkout/${reference}/verify`)
      .set(as.auth);

  const unlocked = async (design: string, id = weddingId) => {
    const res = await ctx
      .http()
      .get(`/api/v1/weddings/${id}/keepsakes/entitlement`)
      .set(owner.auth)
      .expect(200);
    return (res.body.data.designs as Body[]).find((d) => d.design === design)!
      .unlocked as boolean;
  };

  const statusOf = async (reference: string) =>
    (
      await ctx.db.paymentTransaction.findUniqueOrThrow({
        where: { reference },
      })
    ).status;

  const webhook = (event: Body, signature?: string) => {
    const raw = JSON.stringify(event);
    return ctx
      .http()
      .post('/api/v1/payments/paystack/webhook')
      .set('content-type', 'application/json')
      .set('x-paystack-signature', signature ?? StubPaymentProvider.sign(raw))
      .send(raw);
  };

  const paidEvent = (reference: string) => ({
    event: 'charge.success',
    data: { reference },
  });

  /** Starts a checkout, and makes the provider say it was paid in full. */
  async function startAndPay(design = 'heirloom') {
    const res = await checkout({ design }).expect(201);
    const { reference, amount, currency } = res.body.data as Body;
    paystack.outcomes.set(reference, { status: 'success', amount, currency });
    return reference as string;
  }

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
    paystack = ctx.app
      .get(PaymentProviders)
      .byName('paystack') as StubPaymentProvider;
    stores = ctx.app.get(StoreReceiptVerifier) as StubStoreReceiptVerifier;
    owner = await signInAs(ctx, OWNER_PHONE);
    weddingId = await newWedding(owner);
    await ctx.db.keepsakePrice.deleteMany();
    await price('classic', 'NGN', 0);
    await price('heirloom', 'NGN', 600000);
    await price('signature', 'NGN', 1200000);
    await price('heirloom', 'USD', 1000);
  });

  afterEach(async () => {
    await ctx.app.close();
  });

  describe('starting a checkout', () => {
    it('records what must be paid, from the server, and unlocks nothing yet', async () => {
      const res = await checkout({ design: 'heirloom' }).expect(201);
      expect(res.body.data).toMatchObject({
        design: 'heirloom',
        amount: 600000,
        currency: 'NGN',
        checkoutUrl: expect.stringContaining('https://checkout.stub.invalid/'),
      });
      const row = await ctx.db.paymentTransaction.findFirstOrThrow({
        where: { keepsakePurchase: { weddingId } },
        include: { keepsakePurchase: true },
      });
      expect(row.keepsakePurchase).toMatchObject({ design: 'heirloom' });
      expect(row).toMatchObject({
        provider: 'paystack',
        reference: res.body.data.reference,
        amount: 600000,
        currency: 'NGN',
        status: 'pending',
        buyerUserId: owner.userId,
      });
      expect(await unlocked('heirloom')).toBe(false);
      // A phone-only account gets a placeholder address for the receipt.
      expect(paystack.checkouts[0]).toMatchObject({
        amount: 600000,
        currency: 'NGN',
        metadata: { weddingId, design: 'heirloom' },
      });
      expect(paystack.checkouts[0].email).toMatch(
        /^buyer-[\w-]+@pay\.onarsvp\.com$/,
      );
      expect(paystack.checkouts[0].returnUrl).toContain(
        `/weddings/${weddingId}`,
      );
    });

    it('uses the account email when there is one', async () => {
      await ctx.db.user.update({
        where: { id: owner.userId },
        data: { email: 'tolu@example.com' },
      });
      await checkout().expect(201);
      expect(paystack.checkouts[0].email).toBe('tolu@example.com');
    });

    it('charges in the fallback currency when the wedding’s own isn’t priced', async () => {
      const ghana = await newWedding(owner, 'GHS');
      const res = await checkout({ design: 'heirloom' }, ghana).expect(201);
      expect(res.body.data).toMatchObject({ amount: 1000, currency: 'USD' });
    });

    it('refuses what cannot be bought, without recording anything', async () => {
      // Already unlocked: Classic is free.
      expect(
        (await checkout({ design: 'classic' }).expect(409)).body.code,
      ).toBe('KEEPSAKE_ALREADY_UNLOCKED');
      // No price in NGN or USD for this one.
      await ctx.db.keepsakePrice.deleteMany({ where: { design: 'signature' } });
      expect(
        (await checkout({ design: 'signature' }).expect(422)).body.code,
      ).toBe('KEEPSAKE_NOT_FOR_SALE');
      // A currency the provider can't charge.
      await price('heirloom', 'EUR', 900);
      const euro = await newWedding(owner, 'EUR');
      expect(
        (await checkout({ design: 'heirloom' }, euro).expect(422)).body.code,
      ).toBe('CHECKOUT_CURRENCY_UNSUPPORTED');
      await checkout({ design: 'gold' }).expect(422);
      expect(await ctx.db.paymentTransaction.count()).toBe(0);
    });

    it('refuses a design that is already bought', async () => {
      await verify(await startAndPay()).expect(200);
      expect(
        (await checkout({ design: 'heirloom' }).expect(409)).body.code,
      ).toBe('KEEPSAKE_ALREADY_UNLOCKED');
    });

    it('only sends the buyer back to the web app', async () => {
      const bad = await checkout({
        design: 'heirloom',
        returnUrl: 'https://evil.example/steal',
      }).expect(422);
      expect(bad.body.field).toBe('returnUrl');
      await checkout({
        design: 'heirloom',
        returnUrl: `http://localhost:4200/weddings/${weddingId}/keepsake`,
      }).expect(201);
    });

    it('leaves nothing behind when the provider is down', async () => {
      paystack.failing = true;
      const res = await checkout().expect(503);
      expect(res.body.code).toBe('PAYMENTS_UNAVAILABLE');
      expect(await ctx.db.paymentTransaction.count()).toBe(0);
    });

    it('says so when the merchant account cannot charge in the currency, and records nothing', async () => {
      paystack.rejects = 'currency';
      const res = await checkout().expect(422);
      expect(res.body.code).toBe('CHECKOUT_CURRENCY_UNSUPPORTED');
      expect(await ctx.db.paymentTransaction.count()).toBe(0);
      // Any other refusal from the provider is a "try again", with nothing recorded.
      paystack.rejects = 'other';
      expect((await checkout().expect(503)).body.code).toBe(
        'PAYMENTS_UNAVAILABLE',
      );
      expect(await ctx.db.paymentTransaction.count()).toBe(0);
    });

    it('is for owners and co-hosts only', async () => {
      const stranger = await signInAs(ctx, STRANGER_PHONE);
      await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/keepsakes/checkout`)
        .set(stranger.auth)
        .send({ design: 'heirloom' })
        .expect(404);
      const planner = await signInAs(ctx, HELPER_PHONE);
      const invite = await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/members`)
        .set(owner.auth)
        .send({ displayName: 'Plan', phone: HELPER_PHONE, role: 'planner' })
        .expect(201);
      const token = (invite.body.data.inviteUrl as string).split('/').pop();
      await ctx
        .http()
        .post('/api/v1/members/join')
        .set(planner.auth)
        .send({ token })
        .expect(200);
      await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/keepsakes/checkout`)
        .set(planner.auth)
        .send({ design: 'heirloom' })
        .expect(403);
    });
  });

  describe('confirming a payment', () => {
    it('unlocks when the provider says it was paid, and only for that design', async () => {
      const reference = await startAndPay('heirloom');
      const res = await verify(reference).expect(200);
      expect(res.body.data).toEqual({
        design: 'heirloom',
        status: 'paid',
        unlocked: true,
      });
      expect(await unlocked('heirloom')).toBe(true);
      expect(await unlocked('signature')).toBe(false);
      const row = await ctx.db.paymentTransaction.findFirstOrThrow({
        where: { reference },
      });
      expect(row.status).toBe('paid');
      expect(row.paidAt).not.toBeNull();
      // Repeating is harmless.
      expect((await verify(reference).expect(200)).body.data.status).toBe(
        'paid',
      );
      expect(
        await ctx.db.keepsakePurchase.count({ where: { weddingId } }),
      ).toBe(1);
    });

    it('stays locked while the provider says pending, failed or abandoned', async () => {
      const res = await checkout().expect(201);
      const reference = res.body.data.reference as string;
      expect((await verify(reference).expect(200)).body.data).toMatchObject({
        status: 'pending',
        unlocked: false,
      });
      paystack.outcomes.set(reference, { status: 'abandoned' });
      expect((await verify(reference).expect(200)).body.data.status).toBe(
        'failed',
      );
      expect(await unlocked('heirloom')).toBe(false);
    });

    it('does not unlock for a payment that is not what was asked', async () => {
      const res = await checkout().expect(201);
      const reference = res.body.data.reference as string;
      // Paid 1,000 kobo for a 6,000 naira design.
      paystack.outcomes.set(reference, {
        status: 'success',
        amount: 100000,
        currency: 'NGN',
      });
      expect((await verify(reference).expect(200)).body.data.status).toBe(
        'pending',
      );
      paystack.outcomes.set(reference, {
        status: 'success',
        amount: 600000,
        currency: 'USD',
      });
      expect((await verify(reference).expect(200)).body.data.status).toBe(
        'pending',
      );
      expect(await unlocked('heirloom')).toBe(false);
    });

    it('unlocks when the buyer was charged a fee on top, but not for a different price', async () => {
      const res = await checkout().expect(201);
      const reference = res.body.data.reference as string;
      // Paystack added its fee: charged 6,090 naira for the 6,000 asked.
      paystack.outcomes.set(reference, {
        status: 'success',
        amount: 609000,
        requestedAmount: 600000,
        currency: 'NGN',
      });
      expect((await verify(reference).expect(200)).body.data.status).toBe(
        'paid',
      );

      // A bigger charge for a different asked price is not this checkout.
      const other = await newWedding(owner);
      const res2 = await checkout({ design: 'heirloom' }, other).expect(201);
      paystack.outcomes.set(res2.body.data.reference, {
        status: 'success',
        amount: 700000,
        requestedAmount: 100000,
        currency: 'NGN',
      });
      expect(
        (await verify(res2.body.data.reference, other).expect(200)).body.data
          .status,
      ).toBe('pending');
    });

    it('accepts a charge above the price when the provider does not say what was asked, never below', async () => {
      const res = await checkout().expect(201);
      const reference = res.body.data.reference as string;
      paystack.outcomes.set(reference, {
        status: 'success',
        amount: 599999,
        currency: 'NGN',
      });
      expect((await verify(reference).expect(200)).body.data.status).toBe(
        'pending',
      );
      paystack.outcomes.set(reference, {
        status: 'success',
        amount: 609000,
        currency: 'NGN',
      });
      expect((await verify(reference).expect(200)).body.data.status).toBe(
        'paid',
      );
    });

    it('is only visible to the wedding it belongs to', async () => {
      const reference = await startAndPay();
      const other = await newWedding(owner);
      await verify(reference, other).expect(404);
      await verify('ona_unknown').expect(404);
      // Checked in the database: reading the entitlement would settle it.
      expect(await statusOf(reference)).toBe('pending');
    });
  });

  describe('when the buyer never comes back and the webhook never arrives', () => {
    const entitlement = () =>
      ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}/keepsakes/entitlement`)
        .set(owner.auth)
        .expect(200);

    it('unlocks the design when the wedding is next read, with no verify call and no webhook', async () => {
      await startAndPay('heirloom');
      const res = await entitlement();
      const heirloom = (res.body.data.designs as Body[]).find(
        (d) => d.design === 'heirloom',
      )!;
      expect(heirloom.unlocked).toBe(true);
      expect(
        (
          await ctx.db.paymentTransaction.findFirstOrThrow({
            where: { keepsakePurchase: { weddingId } },
          })
        ).status,
      ).toBe('paid');
    });

    it('also unlocks when someone tries to make a keepsake with the design', async () => {
      await startAndPay('heirloom');
      await ctx
        .http()
        .post(`/api/v1/weddings/${weddingId}/keepsakes`)
        .set(owner.auth)
        .send({
          design: 'heirloom',
          invitationIds: [
            (await ctx.db.invitation.findFirstOrThrow({ where: { weddingId } }))
              .id,
          ],
          lookFromInvitationId: (
            await ctx.db.invitation.findFirstOrThrow({ where: { weddingId } })
          ).id,
          include: { came: true, notes: true, songs: true, details: true },
          size: 'a4',
        })
        .expect(202);
    });

    it('leaves an unpaid checkout locked, and asks the provider only every few seconds', async () => {
      const res = await checkout().expect(201);
      const reference = res.body.data.reference as string;
      await entitlement();
      await entitlement();
      await entitlement();
      expect(paystack.verifies.get(reference)).toBe(1);
      expect(await unlocked('heirloom')).toBe(false);
    });

    it('is not fooled by a payment for the wrong amount', async () => {
      const res = await checkout().expect(201);
      paystack.outcomes.set(res.body.data.reference, {
        status: 'success',
        amount: 100,
        currency: 'NGN',
      });
      expect(await unlocked('heirloom')).toBe(false);
    });

    it('still answers when the provider is down, and skips checkouts older than two days', async () => {
      const res = await checkout().expect(201);
      const reference = res.body.data.reference as string;
      paystack.failing = true;
      await entitlement();
      paystack.failing = false;
      paystack.outcomes.set(reference, {
        status: 'success',
        amount: 600000,
        currency: 'NGN',
      });
      await ctx.redis.flushdb();
      await ctx.db.paymentTransaction.updateMany({
        where: { reference },
        data: { createdAt: new Date(Date.now() - 3 * 86_400_000) },
      });
      expect(await unlocked('heirloom')).toBe(false);
      // The buyer coming back still works for an old one.
      await verify(reference).expect(200);
      expect(await unlocked('heirloom')).toBe(true);
    });
  });

  describe('Paystack’s webhook', () => {
    it('refuses a notification it did not sign', async () => {
      const reference = await startAndPay();
      const forged = await webhook(paidEvent(reference), 'not-a-signature');
      expect(forged.status).toBe(401);
      expect(forged.body.code).toBe('INVALID_NOTIFICATION');
      const unsigned = await ctx
        .http()
        .post('/api/v1/payments/paystack/webhook')
        .send(paidEvent(reference));
      expect(unsigned.status).toBe(401);
      expect(await statusOf(reference)).toBe('pending');
    });

    it('warns support about a payment with no checkout on record, and only for our own references', async () => {
      const warn = vi.spyOn(ctx.app.get(LoggerService), 'warn');
      await webhook(paidEvent('ona_purgedcheckout')).expect(200);
      await webhook(paidEvent('someone-elses-reference')).expect(200);
      const warnings = warn.mock.calls.map((call) => String(call[0]));
      warn.mockRestore();
      expect(warnings.some((m) => m.includes('ona_purgedcheckout'))).toBe(true);
      expect(warnings.some((m) => m.includes('someone-elses-reference'))).toBe(
        false,
      );
    });

    it('unlocks from a signed charge.success, once however often it is sent', async () => {
      const reference = await startAndPay();
      await webhook(paidEvent(reference)).expect(200);
      await webhook(paidEvent(reference)).expect(200);
      expect(await unlocked('heirloom')).toBe(true);
      expect(
        await ctx.db.keepsakePurchase.count({ where: { weddingId } }),
      ).toBe(1);
    });

    it('emails one receipt, however often the payment is confirmed', async () => {
      await ctx.db.user.update({
        where: { id: owner.userId },
        data: { email: 'tolu@example.com', name: 'Tolu Adeyemi' },
      });
      const email = vi.spyOn(ctx.app.get(EmailService), 'send');
      const reference = await startAndPay();
      await webhook(paidEvent(reference)).expect(200);
      await webhook(paidEvent(reference)).expect(200);
      const receipts = email.mock.calls.filter(([m]) =>
        m.subject.startsWith('Receipt ·'),
      );
      expect(receipts).toHaveLength(1);
      expect(receipts[0][0].html).toContain('₦6,000.00');
      expect(receipts[0][0].html).toContain(reference);
    });

    it('asks the provider rather than believing the notification', async () => {
      // Signed and says success, but Paystack itself says it isn't paid.
      const res = await checkout().expect(201);
      await webhook(paidEvent(res.body.data.reference)).expect(200);
      expect(await unlocked('heirloom')).toBe(false);
    });

    it('answers 200 to what it does not know, so it is not retried for nothing', async () => {
      await webhook(paidEvent('ona_nothing')).expect(200);
      await webhook({ event: 'transfer.success', data: {} }).expect(200);
    });

    it('locks the design again on a full refund, and keeps a keepsake already made', async () => {
      const reference = await startAndPay();
      await webhook(paidEvent(reference)).expect(200);
      await webhook({
        event: 'refund.processed',
        data: { transaction_reference: reference, amount: 600000 },
      }).expect(200);
      expect(await unlocked('heirloom')).toBe(false);
      expect(
        (
          await ctx.db.paymentTransaction.findFirstOrThrow({
            where: { reference },
          })
        ).status,
      ).toBe('refunded');
      // A late "paid" notification can't bring it back.
      await webhook(paidEvent(reference)).expect(200);
      expect(await unlocked('heirloom')).toBe(false);
    });

    it('leaves the design unlocked on a partial refund', async () => {
      const reference = await startAndPay();
      await webhook(paidEvent(reference)).expect(200);
      await webhook({
        event: 'refund.processed',
        data: { transaction_reference: reference, amount: 100000 },
      }).expect(200);
      expect(await unlocked('heirloom')).toBe(true);
    });
  });

  describe('store purchases (the fallback)', () => {
    const receipt = (body: Body) => JSON.stringify(body);
    const redeem = (platform: string, body: Body | string, id = weddingId) =>
      ctx
        .http()
        .post(`/api/v1/weddings/${id}/keepsakes/store-purchase`)
        .set(owner.auth)
        .send({
          platform,
          receipt: typeof body === 'string' ? body : receipt(body),
        });

    it('lists each design’s store product and whether web checkout can charge', async () => {
      const res = await ctx
        .http()
        .get(`/api/v1/weddings/${weddingId}/keepsakes/entitlement`)
        .set(owner.auth)
        .expect(200);
      expect(res.body.data.checkoutAvailable).toBe(true);
      expect(
        Object.fromEntries(
          (res.body.data.designs as Body[]).map((d) => [
            d.design,
            d.storeProductId,
          ]),
        ),
      ).toEqual({
        classic: 'ona.keepsake.classic',
        heirloom: 'ona.keepsake.heirloom',
        signature: 'ona.keepsake.signature',
      });
    });

    it('unlocks the design the store vouches for, whatever the app says', async () => {
      const res = await redeem('apple', {
        reference: 'tx-1001',
        productId: 'ona.keepsake.signature',
        accountReference: weddingId,
        amount: 1999,
        currency: 'USD',
      }).expect(200);
      expect(res.body.data).toEqual({
        design: 'signature',
        status: 'paid',
        unlocked: true,
      });
      expect(await unlocked('signature')).toBe(true);
      expect(await unlocked('heirloom')).toBe(false);
      expect(
        await ctx.db.paymentTransaction.findFirstOrThrow({
          where: { keepsakePurchase: { weddingId } },
        }),
      ).toMatchObject({
        provider: 'apple',
        reference: 'apple:tx-1001',
        amount: 1999,
        currency: 'USD',
        status: 'paid',
      });
    });

    it('is safe to repeat, but one purchase unlocks one wedding', async () => {
      const first = {
        reference: 'tx-2002',
        productId: 'ona.keepsake.heirloom',
        accountReference: weddingId,
      };
      await redeem('google', first).expect(200);
      await redeem('google', first).expect(200);
      expect(
        await ctx.db.keepsakePurchase.count({ where: { weddingId } }),
      ).toBe(1);

      const other = await newWedding(owner);
      // Made for the first wedding.
      expect((await redeem('google', first, other).expect(409)).body.code).toBe(
        'STORE_PURCHASE_FOR_ANOTHER_WEDDING',
      );
      // No account reference at all: the first claim still wins.
      expect(
        (
          await redeem(
            'google',
            { reference: 'tx-2002', productId: 'ona.keepsake.heirloom' },
            other,
          ).expect(409)
        ).body.code,
      ).toBe('STORE_PURCHASE_ALREADY_USED');
      expect(await unlocked('heirloom', other)).toBe(false);
    });

    it('refuses a receipt the store does not vouch for, or a product that is not a design', async () => {
      expect((await redeem('apple', 'garbage').expect(422)).body.code).toBe(
        'STORE_PURCHASE_INVALID',
      );
      expect(
        (
          await redeem('apple', {
            reference: 'tx-3',
            productId: 'com.other.thing',
          }).expect(422)
        ).body.code,
      ).toBe('STORE_PRODUCT_UNKNOWN');
      await redeem('windows', { reference: 'x', productId: 'y' }).expect(422);
      expect(await ctx.db.paymentTransaction.count()).toBe(0);
    });

    it('locks the design again when the store reports a refund', async () => {
      await redeem('apple', {
        reference: 'tx-4004',
        productId: 'ona.keepsake.heirloom',
        accountReference: weddingId,
      }).expect(200);
      await ctx
        .http()
        .post('/api/v1/payments/store/apple/notifications')
        .set('content-type', 'application/json')
        .send(JSON.stringify({ refunded: 'tx-4004' }))
        .expect(200);
      expect(await unlocked('heirloom')).toBe(false);
      // Redeeming the refunded receipt again doesn't bring it back.
      const again = await redeem('apple', {
        reference: 'tx-4004',
        productId: 'ona.keepsake.heirloom',
        accountReference: weddingId,
      }).expect(200);
      expect(again.body.data).toMatchObject({
        status: 'refunded',
        unlocked: false,
      });
      expect(await unlocked('heirloom')).toBe(false);
    });

    it('refuses a store notification it cannot vouch for', async () => {
      stores.genuine = false;
      const res = await ctx
        .http()
        .post('/api/v1/payments/store/google/notifications')
        .set('content-type', 'application/json')
        .send(JSON.stringify({ refunded: 'tx-1' }))
        .expect(401);
      expect(res.body.code).toBe('INVALID_NOTIFICATION');
      await ctx
        .http()
        .post('/api/v1/payments/store/windows/notifications')
        .set('content-type', 'application/json')
        .send('{}')
        .expect(400);
    });
  });

  it('forgets checkouts nobody paid for after a month, never a paid one', async () => {
    const unpaid = (await checkout().expect(201)).body.data.reference;
    const paid = await startAndPay('signature');
    await verify(paid).expect(200);
    const service = ctx.app.get(KeepsakePurchasesService);
    expect(await service.purgeStaleCheckouts(new Date())).toBe(0);
    expect(
      await service.purgeStaleCheckouts(new Date(Date.now() + 31 * 86_400_000)),
    ).toBe(1);
    expect(
      await ctx.db.paymentTransaction.findUnique({
        where: { reference: unpaid },
      }),
    ).toBeNull();
    expect(await unlocked('signature')).toBe(true);
  });
});
