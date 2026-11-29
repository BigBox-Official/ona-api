import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminBaseController } from '../admin-base.controller';
import { SuspendDto } from '../dto/suspend.dto';
import { AdminWeddingsService } from './admin-weddings.service';
import {
  AdminGuestListFilterDto,
  AdminWeddingFilterDto,
} from './dto/admin-wedding-filter.dto';
import { GrantKeepsakeDesignDto } from './dto/grant-keepsake-design.dto';
import { RefundKeepsakePaymentDto } from './dto/refund-keepsake-payment.dto';
import { AdminKeepsakeRefundEntity } from './entities/admin-keepsake-refund.entity';
import { AdminKeepsakePurchaseEntity } from './entities/admin-keepsake-purchase.entity';
import { AdminGuestEntity } from './entities/admin-guest.entity';
import {
  AdminWeddingDetailEntity,
  AdminWeddingEntity,
} from './entities/admin-wedding.entity';

@Controller('weddings')
export class AdminWeddingsController extends AdminBaseController {
  constructor(private readonly weddings: AdminWeddingsService) {
    super();
  }

  @Get()
  @ApiDoc({
    summary: 'Weddings, newest first',
    description:
      '`search` matches either name or the link name (any part, ignoring case), an old link name, or an exact wedding id.',
    type: AdminWeddingEntity,
    isArray: true,
    isPaginated: true,
  })
  list(@Query() filter: AdminWeddingFilterDto) {
    return this.weddings.list(filter);
  }

  @Get(':id')
  @ApiDoc({
    summary:
      'One wedding: hosts and helpers, events with reply counts, keepsakes',
    type: AdminWeddingDetailEntity,
  })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.weddings.detail(id);
  }

  @Get(':id/parties')
  @ApiDoc({
    summary: 'The guest list, with contacts and replies',
    description:
      'Newest first. `search` works like the couple’s (names, phone however typed, email). One audit entry per look (see ADMIN-API.md §6). Personal link tokens are never included.',
    type: AdminGuestEntity,
    isArray: true,
    isPaginated: true,
  })
  guests(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() filter: AdminGuestListFilterDto,
  ) {
    return this.weddings.guests(admin, id, filter);
  }

  @Get(':id/keepsake-purchases')
  @ApiDoc({
    summary: 'The keepsake designs this wedding has bought or been given',
    description: 'Newest first. Refunded ones are kept, marked `refunded`.',
    type: AdminKeepsakePurchaseEntity,
    isArray: true,
  })
  keepsakePurchases(@Param('id', ParseUUIDPipe) id: string) {
    return this.weddings.keepsakePurchases(id);
  }

  @Post(':id/keepsake-purchases')
  @ApiDoc({
    summary: 'Give a wedding a keepsake design',
    description:
      'Unlocks that one design for the whole wedding without a payment (`provider: admin`, in the wedding’s currency). Designs are separate: it unlocks nothing else. Audit: `wedding.keepsake_granted`.',
    status: 201,
    type: AdminKeepsakePurchaseEntity,
  })
  grantKeepsakeDesign(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GrantKeepsakeDesignDto,
  ) {
    return this.weddings.grantKeepsakeDesign(admin, id, dto.design);
  }

  @Post(':id/keepsake-purchases/:purchaseId/refund')
  @HttpCode(200)
  @ApiDoc({
    summary: 'Lock a keepsake design again, without moving money',
    description:
      'Only marks the purchase `refunded` in our records, so the design locks again (unless it is free). It never gives money back: use it to take back an admin grant, or to record a refund that was made in the provider’s dashboard when its notification never arrived. To refund a real payment, use `…/refund-payment`. Audit: `wedding.keepsake_refunded`.',
    status: 200,
    type: AdminKeepsakePurchaseEntity,
  })
  refundKeepsakePurchase(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('purchaseId', ParseUUIDPipe) purchaseId: string,
  ) {
    return this.weddings.refundKeepsakePurchase(admin, id, purchaseId);
  }

  @Post(':id/keepsake-purchases/:purchaseId/refund-payment')
  @HttpCode(200)
  @ApiDoc({
    summary: 'Refund a keepsake payment through its provider',
    description:
      'Asks Paystack or Flutterwave to give the buyer their money back (the price; a fee the buyer paid on top isn’t refunded). Body: `{ confirm: "REFUND", amount?, reason }`; `amount` in minor units, up to the price, and less is a partial refund. Only a `paid` purchase made through a provider that is switched on: a grant or a store purchase answers `422 NOT_REFUNDABLE_HERE` (Apple and Google refund their own). The design stays unlocked until the provider’s notification says the refund is through, and then locks (a partial refund never locks); the purchase stays `paid` until then. A repeat within a minute is `409 REFUND_IN_PROGRESS`. Provider refusals are `422 REFUND_REFUSED` with its reason; an unreachable provider is `503 PAYMENTS_UNAVAILABLE`, and nothing was sent. Audit: `wedding.keepsake_refund_requested`.',
    status: 200,
    type: AdminKeepsakeRefundEntity,
  })
  refundKeepsakePayment(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('purchaseId', ParseUUIDPipe) purchaseId: string,
    @Body() dto: RefundKeepsakePaymentDto,
  ) {
    return this.weddings.refundKeepsakePayment(admin, id, purchaseId, dto);
  }

  @Post(':id/suspend')
  @ApiDoc({
    summary: 'Suspend a wedding',
    description:
      'Every guest link becomes a 404 and hosts get `403 WEDDING_SUSPENDED` on any change; they can still read and export. Sending it again updates the reason.',
    status: 200,
    type: AdminWeddingDetailEntity,
  })
  suspend(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SuspendDto,
  ) {
    return this.weddings.suspend(admin, id, dto.reason);
  }

  @Delete(':id/suspend')
  @ApiDoc({
    summary: 'Lift a wedding’s suspension',
    type: AdminWeddingDetailEntity,
  })
  unsuspend(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.weddings.unsuspend(admin, id);
  }
}
