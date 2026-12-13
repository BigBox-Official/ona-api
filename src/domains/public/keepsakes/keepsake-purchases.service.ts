import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  Prisma,
  type KeepsakePurchase,
  type PaymentTransaction,
} from '@prisma-generated/client';
import { EntitlementsService } from '@domains/public/invitations/services/entitlements.service';
import { WeddingPolicy } from '@domains/public/weddings/utils/wedding-policy.service';
import {
  designOfStoreProduct,
  type KeepsakeDesign,
} from '@ona-domain/keepsake-designs';
import { WeddingEmailsService } from '@shared/email/services/wedding-emails.service';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { JobsService } from '@shared/jobs/jobs.service';
import { RedisService } from '@shared/redis/redis.service';
import { LoggerService } from '@shared/logger/logger.service';
import { toMinor } from '@ona-domain/money';
import {
  CheckoutRejected,
  type PaymentEvent,
  type PaymentProvider,
} from '@shared/payments/payment-provider';
import { PaymentProviders } from '@shared/payments/payment-providers';
import {
  resolveAllRefundRequests,
  resolveRefundRequest,
} from '@shared/payments/refund-requests';
import {
  type StorePlatform,
  StorePurchaseInvalid,
  StoreReceiptVerifier,
} from '@shared/payments/store-receipt-verifier';
import { randomToken } from '@utils/functions/random-token';
import { sanitizeToClass } from '@utils/functions/serialization';
import { validationFailed } from '@utils/functions/validation-failed';
import { Constants } from '@utils/constants/constants';
import { TimeHelpers } from '@utils/functions/time-utils';
import type {
  CheckoutKeepsakeDto,
  RedeemStorePurchaseDto,
} from './dto/checkout-keepsake.dto';
import {
  KeepsakeCheckoutEntity,
  KeepsakePurchaseResultEntity,
} from './entities/keepsake-purchase.entity';
import { assertGuestsKept } from './utils/keepsake-errors';

export const PURCHASE_JOBS = { purgeCheckouts: 'keepsake:purge-checkouts' };

/** A checkout nobody paid for is forgotten after this long (a late payment still finds its row until then). */
const PENDING_KEPT_DAYS = 30;

/** A checkout older than this isn't checked again by the fallback (the buyer can still verify it). */
const RECHECK_WITHIN_DAYS = 2;
/** Most checkouts the fallback asks the provider about at once. */
const RECHECK_LIMIT = 3;
/** The same checkout is asked about at most this often, however many times the wedding is read. */
const RECHECK_EVERY_SECONDS = 15;

/** What `settle` found out about a payment. */
export type SettleResult =
  'paid' | 'pending' | 'failed' | 'refunded' | 'unknown';

const designName = (design: KeepsakeDesign) =>
  design.charAt(0).toUpperCase() + design.slice(1);

/**
 * Buying a keepsake design for a wedding (DESIGN §19.15). The web and the app
 * pay through Paystack (`PaymentProvider`); store purchases are the fallback
 * (`StoreReceiptVerifier`). A purchase is a `KeepsakePurchase` row and nothing
 * else unlocks a design: a pending one (checkout begun) unlocks nothing; it
 * becomes paid only when the provider itself says it was paid, for exactly
 * the amount and currency we recorded. A refund locks the design again and
 * blocks making another keepsake; one already made is unaffected.
 */
/** Every checkout reference we create starts with this, so a stray payment can be told from another use of the Paystack account. */
const CHECKOUT_REFERENCE_PREFIX = 'ona_';

@Injectable()
export class KeepsakePurchasesService implements OnModuleInit {
  constructor(
    private readonly db: DatabaseService,
    private readonly policy: WeddingPolicy,
    private readonly entitlements: EntitlementsService,
    private readonly payments: PaymentProviders,
    private readonly stores: StoreReceiptVerifier,
    private readonly config: CustomConfigService,
    private readonly jobs: JobsService,
    private readonly redis: RedisService,
    private readonly logger: LoggerService,
    private readonly weddingEmails: WeddingEmailsService,
  ) {}

  onModuleInit() {
    this.jobs.register(PURCHASE_JOBS.purgeCheckouts, async (data) => {
      await this.purgeStaleCheckouts(
        data.now ? new Date(data.now as string) : new Date(),
      );
    });
    this.jobs.schedule(PURCHASE_JOBS.purgeCheckouts, '50 3 * * *');
  }

  /** Starts paying for a design: records what must be paid, and gives the page to pay on. */
  async checkout(userId: string, weddingId: string, dto: CheckoutKeepsakeDto) {
    await this.policy.wedding(userId, weddingId, 'keepsake', { read: true });
    await assertGuestsKept(this.db, weddingId);

    const { currency, designs } =
      await this.entitlements.keepsakeEntitlement(weddingId);
    const entry = designs.find((d) => d.design === dto.design);
    if (entry?.unlocked) {
      throw new ConflictException({
        code: 'KEEPSAKE_ALREADY_UNLOCKED',
        message: `${designName(dto.design)} is already unlocked for this wedding.`,
        field: 'design',
      });
    }
    if (!entry || entry.price === null) {
      throw new UnprocessableEntityException({
        code: 'KEEPSAKE_NOT_FOR_SALE',
        message: `${designName(dto.design)} isn’t for sale yet.`,
        field: 'design',
      });
    }
    const provider = await this.payments.forCurrency(currency);
    if (!provider) {
      throw new UnprocessableEntityException({
        code: 'CHECKOUT_CURRENCY_UNSUPPORTED',
        message: `Paying in ${currency} isn’t available on the web yet.`,
      });
    }

    const returnUrl = this.returnUrl(weddingId, dto.returnUrl);
    const user = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    });
    const reference = `${CHECKOUT_REFERENCE_PREFIX}${randomToken(16)}`;
    const transaction = await this.db.paymentTransaction.create({
      data: {
        provider: provider.name,
        reference,
        amount: entry.price,
        currency,
        status: 'pending',
        buyerUserId: userId,
        keepsakePurchase: { create: { weddingId, design: dto.design } },
      },
    });
    try {
      const { checkoutUrl } = await provider.createCheckout({
        reference,
        // The provider needs an address for its receipt; a phone-only account gets a placeholder.
        email: user.email ?? this.placeholderEmail(userId),
        amount: entry.price,
        currency,
        returnUrl,
        metadata: { weddingId, design: dto.design },
      });
      return sanitizeToClass(KeepsakeCheckoutEntity, {
        reference,
        design: dto.design,
        amount: entry.price,
        currency,
        checkoutUrl,
      });
    } catch (error) {
      // Deleting the transaction takes its purchase with it.
      await this.db.paymentTransaction.delete({
        where: { id: transaction.id },
      });
      if (error instanceof CheckoutRejected && error.reason === 'currency') {
        this.logger.warn(error.message, KeepsakePurchasesService.name);
        throw new UnprocessableEntityException({
          code: 'CHECKOUT_CURRENCY_UNSUPPORTED',
          message: `Paying in ${currency} isn’t available on the web yet.`,
        });
      }
      this.logger.warn(
        `Keepsake checkout could not start: ${(error as Error).message}`,
        KeepsakePurchasesService.name,
      );
      throw new HttpException(
        {
          code: 'PAYMENTS_UNAVAILABLE',
          message: 'We couldn’t start the payment. Please try again shortly.',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  /**
   * The fallback for a payment whose webhook never came and whose buyer never
   * came back (a closed tab, or a local setup Paystack can't reach): when the
   * wedding's keepsake entitlement is read, any recent pending checkout is
   * asked about with the provider. Each one at most every few seconds, a few
   * at a time. It never throws: if Redis or the provider can't answer, the
   * design just stays locked until the buyer verifies or the webhook arrives.
   * Returns whether anything became paid.
   */
  async recheckPending(weddingId: string, now = new Date()): Promise<boolean> {
    const pending = await this.db.paymentTransaction.findMany({
      where: {
        keepsakePurchase: { weddingId },
        status: 'pending',
        provider: { in: this.payments.names() },
        createdAt: {
          gt: new Date(
            now.getTime() - TimeHelpers.daysToMs(RECHECK_WITHIN_DAYS),
          ),
        },
      },
      orderBy: { createdAt: 'desc' },
      take: RECHECK_LIMIT,
      select: { reference: true },
    });
    let unlocked = false;
    for (const { reference } of pending) {
      try {
        const turn = await this.redis.set(
          `payments:recheck:${reference}`,
          '1',
          'EX',
          RECHECK_EVERY_SECONDS,
          'NX',
        );
        if (turn !== 'OK') continue;
        if ((await this.settle(reference)) === 'paid') unlocked = true;
      } catch (error) {
        this.logger.warn(
          `Could not recheck a pending keepsake payment: ${(error as Error).message}`,
          KeepsakePurchasesService.name,
        );
      }
    }
    return unlocked;
  }

  /** The buyer is back from the payment page: ask the provider and unlock at once if it was paid. */
  async verify(userId: string, weddingId: string, reference: string) {
    await this.policy.wedding(userId, weddingId, 'keepsake', { read: true });
    const purchase = await this.db.keepsakePurchase.findFirst({
      where: { weddingId, transaction: { reference } },
    });
    if (!purchase) {
      throw new HttpException(
        { code: 'PURCHASE_NOT_FOUND', message: 'We can’t find that payment.' },
        HttpStatus.NOT_FOUND,
      );
    }
    let result = await this.settle(reference);
    if (result === 'unknown') result = 'pending';
    return sanitizeToClass(KeepsakePurchaseResultEntity, {
      design: purchase.design,
      status: result,
      unlocked: result === 'paid',
    });
  }

  /**
   * A payment came back as paid (a webhook, or the buyer returning). Asks the
   * provider rather than believing the caller, and unlocks only if the amount
   * and currency are what we recorded. Safe to run any number of times.
   */
  async settle(reference: string): Promise<SettleResult> {
    const transaction = await this.db.paymentTransaction.findUnique({
      where: { reference },
    });
    const provider = transaction && this.payments.byName(transaction.provider);
    if (!transaction || !provider) {
      // One of ours (our references start `ona_`) with no row: most likely a
      // payment that finished after the unpaid checkout was purged. The buyer
      // was charged and nothing unlocked, so support needs to see it (the
      // admin grant route unlocks the design).
      if (!transaction && reference.startsWith(CHECKOUT_REFERENCE_PREFIX)) {
        this.logger.warn(
          `Payment ${reference} reached us with no checkout on record. If it was paid, grant the design by hand.`,
          KeepsakePurchasesService.name,
        );
      }
      return 'unknown';
    }
    if (transaction.status === 'paid') return 'paid';
    if (transaction.status === 'refunded') return 'refunded';

    const outcome = await provider.verify(reference);
    if (outcome.status === 'failed' || outcome.status === 'abandoned') {
      return 'failed';
    }
    if (outcome.status !== 'success') return 'pending';
    // Paystack can add its fee to what the buyer is charged (`amount`), so the
    // price we asked for is `requested_amount` when it says. Without that, at
    // least the price must have been charged.
    const asked = outcome.requestedAmount ?? null;
    const amountMatches =
      outcome.amount >= transaction.amount &&
      (asked === null || asked === transaction.amount);
    if (!amountMatches || outcome.currency !== transaction.currency) {
      // Paid, but not what we asked for: unlocks nothing, and someone should look.
      this.logger.warn(
        `Keepsake payment ${reference} does not match its checkout (expected ${transaction.amount} ${transaction.currency}, charged ${outcome.amount} ${outcome.currency}, requested ${asked ?? 'not stated'}).`,
        KeepsakePurchasesService.name,
      );
      return 'pending';
    }
    const paidNow = await this.db.paymentTransaction.updateMany({
      where: { id: transaction.id, status: 'pending' },
      data: {
        status: 'paid',
        paidAt: new Date(),
        ...(outcome.paymentProviderRef && {
          providerRef: outcome.paymentProviderRef,
        }),
      },
    });
    // The receipt goes once, to whichever call (return, webhook or recheck)
    // found it paid first.
    if (paidNow.count === 1) await this.sendReceipt(transaction.id);
    const now = await this.db.paymentTransaction.findUniqueOrThrow({
      where: { id: transaction.id },
      select: { status: true },
    });
    return now.status === 'paid' ? 'paid' : 'refunded';
  }

  /** Never throws: a receipt that can't be sent doesn't un-pay anything. */
  private async sendReceipt(transactionId: string): Promise<void> {
    try {
      const transaction = await this.db.paymentTransaction.findUnique({
        where: { id: transactionId },
        include: { keepsakePurchase: { include: { wedding: true } } },
      });
      const purchase = transaction?.keepsakePurchase;
      if (!transaction || !purchase) return;
      const buyer = await this.db.user.findUnique({
        where: { id: transaction.buyerUserId },
        select: { name: true, email: true },
      });
      if (!buyer?.email) return;
      await this.weddingEmails.receipt({
        to: buyer.email,
        design: purchase.design,
        nameA: purchase.wedding.nameA,
        nameB: purchase.wedding.nameB,
        amount: transaction.amount,
        currency: transaction.currency,
        provider: transaction.provider,
        reference: transaction.reference,
        paidAt: transaction.paidAt ?? new Date(),
        paidBy: buyer.name,
      });
    } catch (error) {
      this.logger.warn(
        `Receipt not sent: ${error instanceof Error ? error.message : String(error)}`,
        KeepsakePurchasesService.name,
      );
    }
  }

  /**
   * The provider says a payment was refunded. Refunds add up (each counted once
   * by the provider's refund id): the design locks again when the total reaches
   * the price, and a part-refund leaves it unlocked. Safe to repeat.
   */
  async refunded(
    event: Extract<PaymentEvent, { kind: 'refunded' }>,
    providerName: PaymentProvider['name'],
  ) {
    const transaction = event.reference
      ? await this.db.paymentTransaction.findUnique({
          where: { reference: event.reference },
        })
      : event.paymentProviderRef
        ? await this.db.paymentTransaction.findFirst({
            where: {
              provider: providerName,
              providerRef: event.paymentProviderRef,
            },
          })
        : null;
    const reference = event.reference ?? event.paymentProviderRef;
    if (!transaction) {
      this.logger.warn(
        `A ${providerName} refund (${reference}) matches no transaction. If it was one of ours, lock the design by hand.`,
        KeepsakePurchasesService.name,
      );
      return;
    }
    if (!this.payments.byName(transaction.provider)) return;
    const amount =
      event.amountMajor === undefined
        ? event.amount
        : toMinor(event.amountMajor, transaction.currency);
    // An amount we can't read exactly is left alone: never lock on a guess.
    if (event.amountMajor !== undefined && amount === null) {
      this.logger.warn(
        `Keepsake refund ${reference} has an amount we can’t read; nothing changed.`,
        KeepsakePurchasesService.name,
      );
      return;
    }
    if (amount !== null && event.providerRefundId) {
      // Count this refund once, by the provider's own id (a notification can
      // arrive twice), and lock only when what has been given back reaches the
      // price. The row lock makes two notifications at once add up correctly.
      const refundedTotal = await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM transactions WHERE id = ${transaction.id}::uuid FOR UPDATE`;
        const counted = await tx.transactionRefund.createMany({
          data: [
            {
              transactionId: transaction.id,
              providerRefundId: event.providerRefundId!,
              amount,
            },
          ],
          skipDuplicates: true,
        });
        // The refund an admin asked for is no longer waiting.
        if (counted.count > 0) {
          await resolveRefundRequest(tx, transaction.id, amount, 'confirmed');
        }
        const total = await tx.transactionRefund.aggregate({
          where: { transactionId: transaction.id },
          _sum: { amount: true },
        });
        return total._sum.amount ?? 0;
      });
      if (refundedTotal < transaction.amount) {
        this.logger.warn(
          `Keepsake payment ${reference} has been refunded ${refundedTotal} of ${transaction.amount}; the design stays unlocked.`,
          KeepsakePurchasesService.name,
        );
        return;
      }
    } else if (amount !== null && amount < transaction.amount) {
      // No refund id to count it by, so a partial one can only be noted.
      await resolveRefundRequest(this.db, transaction.id, amount, 'confirmed');
      this.logger.warn(
        `Keepsake payment ${reference} was refunded in part; the design stays unlocked.`,
        KeepsakePurchasesService.name,
      );
      return;
    }
    await this.db.paymentTransaction.updateMany({
      where: { id: transaction.id, status: { not: 'refunded' } },
      data: { status: 'refunded', refundedAt: new Date() },
    });
    await resolveAllRefundRequests(this.db, transaction.id, 'confirmed');
  }

  /**
   * The provider refused or reversed a refund an admin asked for: the amount is
   * free to ask for again. The design stays as it was. Safe to repeat.
   */
  async refundFailed(
    event: Extract<PaymentEvent, { kind: 'refund_failed' }>,
    providerName: PaymentProvider['name'],
  ) {
    const transaction = event.reference
      ? await this.db.paymentTransaction.findUnique({
          where: { reference: event.reference },
        })
      : event.paymentProviderRef
        ? await this.db.paymentTransaction.findFirst({
            where: {
              provider: providerName,
              providerRef: event.paymentProviderRef,
            },
          })
        : null;
    if (!transaction) return;
    const amount =
      event.amountMajor === undefined
        ? event.amount
        : toMinor(event.amountMajor, transaction.currency);
    this.logger.warn(
      `A ${providerName} refund for keepsake payment ${event.reference ?? event.paymentProviderRef} failed.`,
      KeepsakePurchasesService.name,
    );
    if (amount === null) return;
    await resolveRefundRequest(this.db, transaction.id, amount, 'failed');
  }

  /**
   * An in-app purchase from the App Store or Google Play (the fallback way to
   * pay). The receipt is checked with the store; the design comes from the
   * verified product, never the client; the purchase must carry this
   * wedding's id, and one store purchase can unlock only one wedding.
   */
  async redeemStorePurchase(
    userId: string,
    weddingId: string,
    dto: RedeemStorePurchaseDto,
  ) {
    await this.policy.wedding(userId, weddingId, 'keepsake', { read: true });
    await assertGuestsKept(this.db, weddingId);

    let verified;
    try {
      verified = await this.stores.verifyPurchase(dto.platform, dto.receipt);
    } catch (error) {
      if (error instanceof StorePurchaseInvalid) {
        throw new UnprocessableEntityException({
          code: 'STORE_PURCHASE_INVALID',
          message: 'The store didn’t confirm that purchase.',
          field: 'receipt',
        });
      }
      throw error;
    }
    const design = designOfStoreProduct(verified.productId);
    if (!design) {
      throw new UnprocessableEntityException({
        code: 'STORE_PRODUCT_UNKNOWN',
        message: 'That purchase isn’t a keepsake design.',
        field: 'receipt',
      });
    }
    if (verified.accountReference && verified.accountReference !== weddingId) {
      throw new ConflictException({
        code: 'STORE_PURCHASE_FOR_ANOTHER_WEDDING',
        message: 'That purchase was made for a different wedding.',
      });
    }

    const reference = `${dto.platform}:${verified.reference}`;
    const wedding = await this.db.wedding.findUniqueOrThrow({
      where: { id: weddingId },
      select: { currency: true },
    });
    let transaction: PaymentTransaction & {
      keepsakePurchase: KeepsakePurchase | null;
    };
    try {
      transaction = await this.db.paymentTransaction.create({
        data: {
          provider: dto.platform,
          reference,
          amount: verified.amount ?? 0,
          currency: verified.currency ?? wedding.currency,
          status: 'paid',
          paidAt: new Date(),
          buyerUserId: userId,
          keepsakePurchase: { create: { weddingId, design } },
        },
        include: { keepsakePurchase: true },
      });
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2002'
      ) {
        throw error;
      }
      // Already redeemed: fine for the same wedding (a retry), never for another.
      transaction = await this.db.paymentTransaction.findUniqueOrThrow({
        where: { reference },
        include: { keepsakePurchase: true },
      });
      if (transaction.keepsakePurchase?.weddingId !== weddingId) {
        throw new ConflictException({
          code: 'STORE_PURCHASE_ALREADY_USED',
          message: 'That purchase already unlocked a different wedding.',
        });
      }
    }
    const refunded = transaction.status === 'refunded';
    return sanitizeToClass(KeepsakePurchaseResultEntity, {
      design: transaction.keepsakePurchase?.design ?? design,
      status: refunded ? 'refunded' : 'paid',
      unlocked: !refunded,
    });
  }

  /** A store says a purchase was refunded or revoked. */
  async storeRefunded(platform: StorePlatform, reference: string) {
    await this.db.paymentTransaction.updateMany({
      where: {
        reference: `${platform}:${reference}`,
        status: { not: 'refunded' },
      },
      data: { status: 'refunded', refundedAt: new Date() },
    });
  }

  /** Reads a store's server notification; only one the store really sent is believed. */
  async handleStoreNotification(
    platform: StorePlatform,
    rawBody: Buffer,
    authorization?: string,
  ) {
    let notification;
    try {
      notification = await this.stores.readNotification(
        platform,
        rawBody,
        authorization,
      );
    } catch (error) {
      if (error instanceof StorePurchaseInvalid) {
        throw new UnauthorizedException({
          code: 'INVALID_NOTIFICATION',
          message: 'That notification couldn’t be verified.',
        });
      }
      throw error;
    }
    if (notification.kind === 'refunded') {
      await this.storeRefunded(platform, notification.reference);
    }
  }

  /** Forgets checkouts nobody paid for. */
  async purgeStaleCheckouts(now = new Date()) {
    // A purchase goes with its transaction.
    const { count } = await this.db.paymentTransaction.deleteMany({
      where: {
        status: 'pending',
        createdAt: {
          lt: new Date(now.getTime() - TimeHelpers.daysToMs(PENDING_KEPT_DAYS)),
        },
      },
    });
    return count;
  }

  private returnUrl(weddingId: string, requested: string | undefined) {
    const base = this.config.env.appBaseUrl;
    if (!requested) return `${base}/weddings/${weddingId}`;
    if (new URL(requested).origin !== new URL(base).origin) {
      throw validationFailed(
        'returnUrl',
        'Use a link on the web app, like the wedding’s page.',
      );
    }
    return requested;
  }

  private placeholderEmail(userId: string) {
    // A fixed, valid-looking address: the provider rejects one on `localhost`.
    return `buyer-${userId}@${Constants.PAYMENT_PLACEHOLDER_EMAIL_DOMAIN}`;
  }
}
