import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Put,
} from '@nestjs/common';
import { ApiParam } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminBaseController } from '../admin-base.controller';
import { AdminPaymentsService } from './admin-payments.service';
import { SetPaymentCurrencyDto } from './dto/set-payment-currency.dto';
import { AdminPaymentCurrenciesEntity } from './entities/admin-payment-currencies.entity';

/** `/admin/payments/currencies/:currency` */
class CurrencyParamsDto {
  @Matches(/^[A-Z]{3}$/, {
    message: 'Use a three-letter currency code in capitals.',
  })
  currency!: string;
}

@Controller('payments')
export class AdminPaymentsController extends AdminBaseController {
  constructor(private readonly payments: AdminPaymentsService) {
    super();
  }

  @Get('currencies')
  @ApiDoc({
    summary: 'Which payment provider takes each currency',
    description:
      'The providers that are switched on, and for each currency who takes new checkouts: the admin’s choice, the default (the first configured provider that can charge it), or nobody. Covers every currency a provider supports or a keepsake price uses.',
    type: AdminPaymentCurrenciesEntity,
  })
  currencies() {
    return this.payments.currencies();
  }

  @Put('currencies')
  @ApiDoc({
    summary: 'Choose the provider for a currency',
    description:
      'Only a switched-on provider that can charge the currency (`422 PROVIDER_NOT_CONFIGURED`, `422 PROVIDER_CURRENCY_UNSUPPORTED`). Affects new checkouts only: a payment already started finishes with the provider it began with. Audit: `payment_currency.set`.',
    type: AdminPaymentCurrenciesEntity,
  })
  setCurrency(
    @CurrentUser() admin: AuthUser,
    @Body() dto: SetPaymentCurrencyDto,
  ) {
    return this.payments.setCurrency(admin, dto);
  }

  @Delete('currencies/:currency')
  @HttpCode(204)
  @ApiParam({
    name: 'currency',
    schema: { type: 'string' },
    description: 'ISO currency code in capitals, e.g. GHS',
    example: 'GHS',
  })
  @ApiDoc({
    summary: 'Go back to the default provider for a currency',
    description: 'Removes the choice. Audit: `payment_currency.removed`.',
    status: 204,
    raw: true,
  })
  async removeCurrency(
    @CurrentUser() admin: AuthUser,
    @Param() { currency }: CurrencyParamsDto,
  ): Promise<void> {
    await this.payments.removeCurrency(admin, currency);
  }
}
