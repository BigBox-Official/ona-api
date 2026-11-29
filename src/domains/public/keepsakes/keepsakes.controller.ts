import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { TimeHelpers } from '@utils/functions/time-utils';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import {
  CheckoutKeepsakeDto,
  RedeemStorePurchaseDto,
} from './dto/checkout-keepsake.dto';
import { CreateKeepsakeDto } from './dto/create-keepsake.dto';
import {
  KeepsakeCheckoutEntity,
  KeepsakePurchaseResultEntity,
} from './entities/keepsake-purchase.entity';
import { KeepsakePurchasesService } from './keepsake-purchases.service';
import { KeepsakeEntitlementEntity } from './entities/keepsake-entitlement.entity';
import { KeepsakeEntity } from './entities/keepsake.entity';
import { KeepsakePhotosService } from './keepsake-photos.service';
import { KeepsakePhotoEntity } from './entities/keepsake-photo.entity';
import { KeepsakesService } from './keepsakes.service';

@ApiTags('Keepsake')
@Controller('weddings/:id/keepsakes')
export class KeepsakesController {
  constructor(
    private readonly keepsakes: KeepsakesService,
    private readonly photos: KeepsakePhotosService,
    private readonly purchases: KeepsakePurchasesService,
  ) {}

  @Post()
  @HttpCode(202)
  @ApiDoc({
    summary: 'Make the guest book keepsake (PDF)',
    description:
      'Owner and co-hosts, until guest details are deleted (410 KEEPSAKE_UNAVAILABLE after). `design` defaults to Classic; Heirloom and Signature answer `402 KEEPSAKE_LOCKED` until the wedding has bought them. 5 a day per wedding. Names, notes and songs only. Poll GET …/keepsakes/:jobId until ready.',
    status: 202,
    type: KeepsakeEntity,
  })
  request(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Body() dto: CreateKeepsakeDto,
  ) {
    return this.keepsakes.request(userId, weddingId, dto);
  }

  @Put('photo')
  @ApiConsumes('image/jpeg', 'image/png')
  @ApiBody({ schema: { type: 'string', format: 'binary' } })
  @Throttle({ default: { limit: 20, ttl: TimeHelpers.hoursToMs(1) } })
  @ApiDoc({
    summary: 'Set the Signature keepsake’s cover photo',
    description:
      "The image's own bytes as the request body, with `Content-Type: image/jpeg` or `image/png` (not multipart), up to 10 MB: `415 UNSUPPORTED_PHOTO` for another type, `413` for a bigger file, `422 UNREADABLE_PHOTO` for a file that isn't a photo. The app crops it to the page (portrait, 1 : 1.414, about 2400 px on the long side) and converts to JPEG first, so the server never decodes HEIC. One per wedding: uploading again replaces the old one and deletes its files, and the new photo has a new `photoId`. Every bit of metadata, GPS included, is stripped; only a print copy and a thumbnail are kept, never the original. Owner and co-hosts, and only once the wedding has unlocked Signature: `402 KEEPSAKE_LOCKED` (“Unlock Signature to add a cover photo.”, `field: design`) otherwise, so Ona keeps photos only for weddings that use them; the previews show the pattern page until then. Viewing (GET) and removing (DELETE) always work, so a photo left after a refund can still be seen and deleted; it is kept until the retention purge, so unlocking again doesn't lose it. Deleted with the guest data. Audit-logged (never the file).",
    type: KeepsakePhotoEntity,
  })
  uploadPhoto(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Req() request: { body?: unknown },
  ) {
    return this.photos.upload(userId, weddingId, request.body);
  }

  @Get('photo')
  @ApiDoc({
    summary: 'The Signature keepsake’s cover photo',
    description:
      '`404 KEEPSAKE_PHOTO_NOT_FOUND` when there is none. `thumbnailUrl` works for an hour: ask again for a fresh one.',
    type: KeepsakePhotoEntity,
  })
  getPhoto(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
  ) {
    return this.photos.get(userId, weddingId);
  }

  @Delete('photo')
  @HttpCode(204)
  @ApiDoc({
    summary: 'Remove the cover photo',
    description:
      'Deletes the files. The next Signature book opens with a pattern page instead. Safe to repeat.',
    status: 204,
    raw: true,
  })
  async removePhoto(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
  ): Promise<void> {
    await this.photos.remove(userId, weddingId);
  }

  @Get('entitlement')
  @ApiDoc({
    summary: 'Which keepsake designs this wedding has unlocked, and the prices',
    description:
      'For the design picker and the paywall sheet. Prices come from the server (minor units, with the currency), never from the client. Owner and co-hosts.',
    type: KeepsakeEntitlementEntity,
  })
  entitlement(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
  ) {
    return this.keepsakes.entitlement(userId, weddingId);
  }

  @Post('checkout')
  @Throttle({ default: { limit: 20, ttl: TimeHelpers.hoursToMs(1) } })
  @ApiDoc({
    summary: 'Start paying for a keepsake design',
    description:
      "Owner and co-hosts. Records what must be paid (the design's price in the wedding's currency, from the server) and returns the Paystack page to pay on: open `checkoutUrl` in a browser or in-app browser. After paying, Paystack sends the buyer to `returnUrl` with `?reference=`; call the verify route with it to unlock at once (Paystack's webhook unlocks it too, so the buyer closing the tab loses nothing). `409 KEEPSAKE_ALREADY_UNLOCKED`, `422 KEEPSAKE_NOT_FOR_SALE` (no price), `422 CHECKOUT_CURRENCY_UNSUPPORTED`, `410 KEEPSAKE_UNAVAILABLE` (guests deleted), `503 PAYMENTS_UNAVAILABLE`. 20 an hour.",
    status: 201,
    type: KeepsakeCheckoutEntity,
  })
  checkout(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Body() dto: CheckoutKeepsakeDto,
  ) {
    return this.purchases.checkout(userId, weddingId, dto);
  }

  @Post('checkout/:reference/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 60000, ttl: TimeHelpers.secondsToMs(1) } })
  @ApiDoc({
    summary: 'Check how a payment went, and unlock the design if it was paid',
    description:
      'Asks Paystack itself (never trusts the app) and unlocks only if the amount and currency are what the checkout recorded. `pending` means not confirmed yet: ask again in a few seconds. Safe to repeat.',
    type: KeepsakePurchaseResultEntity,
  })
  verifyCheckout(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Param('reference') reference: string,
  ) {
    return this.purchases.verify(userId, weddingId, reference);
  }

  @Post('store-purchase')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: TimeHelpers.hoursToMs(1) } })
  @ApiDoc({
    summary: 'Unlock a design from an App Store or Google Play purchase',
    description:
      "The fallback way to pay, for when store rules require it. Send the store's receipt; the server checks it with the store and takes the design from the verified product (`ona.keepsake.<design>`), never from the app. The purchase must carry this wedding's id (Apple `appAccountToken`, Google `obfuscatedAccountId`), and one store purchase unlocks one wedding: `409 STORE_PURCHASE_FOR_ANOTHER_WEDDING`, `409 STORE_PURCHASE_ALREADY_USED`, `422 STORE_PURCHASE_INVALID`, `422 STORE_PRODUCT_UNKNOWN`. Repeating the same call is safe. Not live for the real stores yet: `503 STORE_PURCHASES_UNAVAILABLE` in production.",
    type: KeepsakePurchaseResultEntity,
  })
  storePurchase(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Body() dto: RedeemStorePurchaseDto,
  ) {
    return this.purchases.redeemStorePurchase(userId, weddingId, dto);
  }

  @Get(':jobId')
  @ApiDoc({
    summary: 'A keepsake’s progress, and its download link once ready',
    type: KeepsakeEntity,
  })
  status(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Param('jobId', ParseUUIDPipe) jobId: string,
  ) {
    return this.keepsakes.status(userId, weddingId, jobId);
  }
}
