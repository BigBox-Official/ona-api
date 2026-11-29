import { ApiProperty } from '@nestjs/swagger';
import { IsIn, Matches } from 'class-validator';

/** Providers that can take a checkout (not the stores, and not an admin grant). */
export const CHECKOUT_PROVIDERS = [
  'paystack',
  'flutterwave',
  'stripe',
] as const;
export type CheckoutProviderName = (typeof CHECKOUT_PROVIDERS)[number];

export class SetPaymentCurrencyDto {
  @ApiProperty({ example: 'GHS', description: 'ISO currency code, upper case' })
  @Matches(/^[A-Z]{3}$/, {
    message: 'Use a three-letter currency code in capitals, like NGN.',
  })
  currency!: string;

  @ApiProperty({ enum: CHECKOUT_PROVIDERS })
  @IsIn(CHECKOUT_PROVIDERS, {
    message: 'Choose Paystack, Flutterwave or Stripe.',
  })
  provider!: CheckoutProviderName;
}
