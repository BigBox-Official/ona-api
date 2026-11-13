import { Module } from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { BanksController } from './banks.controller';
import { BanksService } from './banks.service';
import { BankDirectory } from './providers/bank-directory';
import { PaystackBankDirectory } from './providers/paystack.directory';
import { StubBankDirectory } from './providers/stub.directory';

/** Banks per country and account name lookups, through Paystack. */
@Module({
  controllers: [BanksController],
  providers: [
    BanksService,
    {
      provide: BankDirectory,
      inject: [CustomConfigService],
      useFactory: (config: CustomConfigService) => {
        const key = config.env.banks.paystackSecretKey;
        if (key) return new PaystackBankDirectory(key);
        if (config.env.production) {
          throw new Error(
            'PAYSTACK_SECRET_KEY is not set. Bank lists need it in production.',
          );
        }
        return new StubBankDirectory();
      },
    },
  ],
})
export class BanksModule {}
