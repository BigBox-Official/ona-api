import { Global, Module } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { AppleStoreVerifier } from './apple-store.verifier';
import { GoogleStoreVerifier } from './google-store.verifier';
import { StoreVerifiers } from './store-verifiers';
import { DatabaseService } from '@shared/database/database.service';
import { FlutterwavePaymentProvider } from './flutterwave-payment.provider';
import type { PaymentProvider } from './payment-provider';
import { PaymentProviders } from './payment-providers';
import { PaystackPaymentProvider } from './paystack-payment.provider';
import { StubPaymentProvider } from './stub-payment.provider';
import {
  StoreReceiptVerifier,
  UnconfiguredStoreVerifier,
} from './store-receipt-verifier';
import { StubStoreReceiptVerifier } from './stub-store-receipt.verifier';

@Global()
@Module({
  providers: [
    {
      provide: PaymentProviders,
      inject: [CustomConfigService, DatabaseService],
      useFactory: (config: CustomConfigService, db: DatabaseService) => {
        const { paystackSecretKey, flutterwave } = config.env.payments;
        if (config.env.production && !paystackSecretKey) {
          throw new Error(
            'PAYSTACK_SECRET_KEY is not set. Keepsake payments need it in production.',
          );
        }
        // Paystack first: where both can charge a currency and no admin has chosen, it wins.
        const providers: PaymentProvider[] = [];
        if (paystackSecretKey) {
          providers.push(new PaystackPaymentProvider(paystackSecretKey));
        }
        if (flutterwave.secretKey && flutterwave.webhookHash) {
          providers.push(
            new FlutterwavePaymentProvider(
              flutterwave.secretKey,
              flutterwave.webhookHash,
            ),
          );
        }
        if (!providers.length) providers.push(new StubPaymentProvider());
        return new PaymentProviders(providers, db);
      },
    },
    {
      provide: StoreReceiptVerifier,
      inject: [CustomConfigService],
      useFactory: (config: CustomConfigService) => {
        const { apple, google } = config.env.payments;
        const googleOn =
          google.packageName &&
          google.serviceAccountJson &&
          google.pubsubAudience &&
          google.pubsubServiceAccountEmail;
        if (apple.bundleId || googleOn) {
          return new StoreVerifiers(
            apple.bundleId
              ? new AppleStoreVerifier({
                  bundleId: apple.bundleId,
                  acceptSandbox: apple.acceptSandbox,
                })
              : null,
            googleOn
              ? new GoogleStoreVerifier({
                  packageName: google.packageName!,
                  serviceAccount: parseServiceAccount(
                    google.serviceAccountJson!,
                  ),
                  pubsubAudience: google.pubsubAudience!,
                  pubsubServiceAccountEmail: google.pubsubServiceAccountEmail!,
                })
              : null,
          );
        }
        return config.env.production
          ? new UnconfiguredStoreVerifier()
          : new StubStoreReceiptVerifier();
      },
    },
  ],
  exports: [PaymentProviders, StoreReceiptVerifier],
})
export class PaymentsModule {}

/** The service account's key file, pasted as one line of JSON or as base64 of the file. */
function parseServiceAccount(value: string) {
  const text = value.trim().startsWith('{')
    ? value
    : Buffer.from(value, 'base64').toString('utf8');
  const key = JSON.parse(text) as {
    client_email?: string;
    private_key?: string;
  };
  if (!key.client_email || !key.private_key) {
    throw new Error(
      'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON must be a service account key with client_email and private_key.',
    );
  }
  return { client_email: key.client_email, private_key: key.private_key };
}
