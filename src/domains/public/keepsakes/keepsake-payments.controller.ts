import {
  Controller,
  HttpCode,
  Param,
  ParseEnumPipe,
  Post,
  Headers,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { PaymentProviders } from '@shared/payments/payment-providers';
import { KeepsakePurchasesService } from './keepsake-purchases.service';
import { STORE_PLATFORMS } from './dto/checkout-keepsake.dto';

const invalid = () =>
  new UnauthorizedException({
    code: 'INVALID_NOTIFICATION',
    message: 'That notification couldn’t be verified.',
  });

/**
 * Notifications from Paystack and the stores. Called by them, not by an app,
 * so they're kept out of the API documents. Their bodies are read raw (see
 * `large-body.middleware.ts`) because the signature covers the exact bytes.
 */
@ApiExcludeController()
@IsPublic()
@Controller('payments')
export class KeepsakePaymentsController {
  constructor(
    private readonly purchases: KeepsakePurchasesService,
    private readonly payments: PaymentProviders,
  ) {}

  @Post('paystack/webhook')
  @HttpCode(200)
  paystack(
    @Req() request: { body?: unknown },
    @Headers('x-paystack-signature') signature: string | undefined,
  ) {
    return this.notification('paystack', request.body, signature);
  }

  /** Flutterwave v3 sends the secret hash we set, back in `verif-hash`: not a signature. */
  @Post('flutterwave/webhook')
  @HttpCode(200)
  flutterwave(
    @Req() request: { body?: unknown },
    @Headers('verif-hash') hash: string | undefined,
  ) {
    return this.notification('flutterwave', request.body, hash);
  }

  /**
   * A provider's notification. A purchase is found by the provider it was made
   * with, whatever currency routing says now, so each provider's route only
   * ever speaks for its own purchases. Never trusted for the outcome: `settle`
   * asks the provider.
   */
  private async notification(
    name: 'paystack' | 'flutterwave',
    raw: unknown,
    credential: string | undefined,
  ) {
    const provider = this.payments.byName(name);
    if (
      !provider ||
      !Buffer.isBuffer(raw) ||
      !provider.isGenuine(raw, credential)
    ) {
      throw invalid();
    }
    let body: unknown;
    try {
      body = JSON.parse(raw.toString('utf8'));
    } catch {
      return {};
    }
    const event = await provider.readEvent(body);
    // Anything but a failure to reach the provider is answered 200, so it doesn't retry for nothing.
    if (event.kind === 'paid') await this.purchases.settle(event.reference);
    if (event.kind === 'refunded') {
      await this.purchases.refunded(event, provider.name);
    }
    if (event.kind === 'refund_failed') {
      await this.purchases.refundFailed(event, provider.name);
    }
    return {};
  }

  @Post('store/:platform/notifications')
  @HttpCode(200)
  async store(
    @Param('platform', new ParseEnumPipe(STORE_PLATFORMS))
    platform: (typeof STORE_PLATFORMS)[number],
    @Req() request: { body?: unknown },
    @Headers('authorization') authorization: string | undefined,
  ) {
    if (!Buffer.isBuffer(request.body)) throw invalid();
    await this.purchases.handleStoreNotification(
      platform,
      request.body,
      authorization,
    );
    return {};
  }
}
