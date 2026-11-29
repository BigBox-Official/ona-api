import { Module } from '@nestjs/common';
import { InvitationsModule } from '@domains/public/invitations/invitations.module';
import { WeddingsModule } from '@domains/public/weddings/weddings.module';
import { KeepsakeDownloadsController } from './keepsake-downloads.controller';
import { KeepsakeNoteCardsController } from './keepsake-note-cards.controller';
import { KeepsakeNoteCardsService } from './keepsake-note-cards.service';
import { KeepsakePaymentsController } from './keepsake-payments.controller';
import { KeepsakePurchasesService } from './keepsake-purchases.service';
import { KeepsakesController } from './keepsakes.controller';
import { KeepsakePhotosService } from './keepsake-photos.service';
import { KeepsakesService } from './keepsakes.service';

@Module({
  imports: [WeddingsModule, InvitationsModule],
  controllers: [
    KeepsakesController,
    KeepsakePaymentsController,
    KeepsakeNoteCardsController,
    KeepsakeDownloadsController,
  ],
  providers: [
    KeepsakesService,
    KeepsakePhotosService,
    KeepsakePurchasesService,
    KeepsakeNoteCardsService,
  ],
  exports: [KeepsakesService, KeepsakePhotosService],
})
export class KeepsakesModule {}
