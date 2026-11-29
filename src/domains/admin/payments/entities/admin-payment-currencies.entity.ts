import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { CHECKOUT_PROVIDERS } from '../dto/set-payment-currency.dto';

@ExposeSwagger()
export class AdminPaymentProviderEntity {
  @ApiProperty({ enum: CHECKOUT_PROVIDERS, enumName: 'CheckoutProvider' })
  provider!: string;

  @ApiProperty({
    type: [String],
    description: 'Currencies this provider can charge in',
  })
  currencies!: string[];
}

@ExposeSwagger()
export class AdminPaymentCurrencyEntity {
  @ApiProperty({ example: 'NGN' })
  currency!: string;

  @ApiProperty({
    enum: CHECKOUT_PROVIDERS,
    enumName: 'CheckoutProvider',
    nullable: true,
    description: 'Who takes new checkouts in this currency; null if nobody can',
  })
  provider!: string | null;

  @ApiProperty({
    enum: CHECKOUT_PROVIDERS,
    enumName: 'CheckoutProvider',
    nullable: true,
    description:
      'The provider an admin chose for this currency, even if it can’t take payments now (switched off, or no longer able to charge it); null when there is no choice',
  })
  chosen!: string | null;

  @ApiProperty({
    enum: ['admin', 'default', 'none'],
    description:
      '`admin`: chosen here. `default`: no choice, so the first configured provider that can charge it. `none`: not available (a choice whose provider is switched off, or no provider supports it).',
  })
  source!: 'admin' | 'default' | 'none';
}

@ExposeSwagger()
export class AdminPaymentCurrenciesEntity {
  @ApiProperty({
    type: [AdminPaymentProviderEntity],
    description: 'The providers that are switched on (have their keys set)',
  })
  @Type(() => AdminPaymentProviderEntity)
  providers!: AdminPaymentProviderEntity[];

  @ApiProperty({ type: [AdminPaymentCurrencyEntity] })
  @Type(() => AdminPaymentCurrencyEntity)
  currencies!: AdminPaymentCurrencyEntity[];
}
