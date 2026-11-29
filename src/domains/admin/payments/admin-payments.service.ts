import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { DatabaseService } from '@shared/database/database.service';
import { PaymentProviders } from '@shared/payments/payment-providers';
import { sanitizeToClass } from '@utils/functions/serialization';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminAuditService } from '../utils/admin-audit.service';
import type { SetPaymentCurrencyDto } from './dto/set-payment-currency.dto';
import { AdminPaymentCurrenciesEntity } from './entities/admin-payment-currencies.entity';

/** Which checkout provider takes each currency. Changes only affect new checkouts. */
@Injectable()
export class AdminPaymentsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly providers: PaymentProviders,
    private readonly audit: AdminAuditService,
  ) {}

  async currencies() {
    const [choices, prices] = await Promise.all([
      this.db.paymentCurrency.findMany(),
      this.db.keepsakePrice.findMany({
        distinct: ['currency'],
        select: { currency: true },
      }),
    ]);
    const codes = new Set<string>([
      ...this.providers.all().flatMap((provider) => provider.currencies),
      ...prices.map((price) => price.currency),
      ...choices.map((choice) => choice.currency),
    ]);
    const chosen = new Map(choices.map((c) => [c.currency, c.provider]));
    const currencies = await Promise.all(
      [...codes].sort().map(async (currency) => {
        const choice = chosen.get(currency) ?? null;
        const provider = await this.providers.forCurrency(currency, choice);
        return {
          currency,
          provider: provider?.name ?? null,
          chosen: choice,
          source: choice
            ? provider
              ? ('admin' as const)
              : ('none' as const)
            : provider
              ? ('default' as const)
              : ('none' as const),
        };
      }),
    );
    return sanitizeToClass(AdminPaymentCurrenciesEntity, {
      providers: this.providers.all().map((provider) => ({
        provider: provider.name,
        currencies: [...provider.currencies],
      })),
      currencies,
    });
  }

  async setCurrency(
    admin: AuthUser,
    { currency, provider }: SetPaymentCurrencyDto,
  ) {
    const chosen = this.providers.byName(provider);
    if (!chosen) {
      throw new UnprocessableEntityException({
        code: 'PROVIDER_NOT_CONFIGURED',
        message: `${provider} isn’t switched on: its keys aren’t set on this server.`,
        field: 'provider',
      });
    }
    if (!chosen.currencies.includes(currency)) {
      throw new UnprocessableEntityException({
        code: 'PROVIDER_CURRENCY_UNSUPPORTED',
        message: `${provider} can’t charge in ${currency}.`,
        field: 'currency',
      });
    }
    await this.db.$transaction(async (tx) => {
      const before = await tx.paymentCurrency.findUnique({
        where: { currency },
      });
      await tx.paymentCurrency.upsert({
        where: { currency },
        create: { currency, provider },
        update: { provider },
      });
      await this.audit.log(
        admin.id,
        'payment_currency.set',
        {},
        { currency, provider, from: before?.provider ?? null },
        tx,
      );
    });
    return this.currencies();
  }

  /** Back to the default: the first configured provider that can charge it. */
  async removeCurrency(admin: AuthUser, currency: string) {
    await this.db.$transaction(async (tx) => {
      const before = await tx.paymentCurrency.findUnique({
        where: { currency },
      });
      const { count } = await tx.paymentCurrency.deleteMany({
        where: { currency },
      });
      if (count) {
        await this.audit.log(
          admin.id,
          'payment_currency.removed',
          {},
          { currency, from: before?.provider ?? null },
          tx,
        );
      }
    });
  }
}
