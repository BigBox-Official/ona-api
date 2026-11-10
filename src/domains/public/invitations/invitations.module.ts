import { Module } from '@nestjs/common';
import { WeddingsModule } from '@domains/public/weddings/weddings.module';
import { InvitationDraftsService } from './services/invitation-drafts.service';
import { InvitationsController } from './invitations.controller';
import { InvitationsService } from './invitations.service';
import { EntitlementsService } from './services/entitlements.service';
import { PreviewTokensService } from './services/preview-tokens.service';

@Module({
  imports: [WeddingsModule],
  controllers: [InvitationsController],
  providers: [
    InvitationsService,
    InvitationDraftsService,
    EntitlementsService,
    PreviewTokensService,
  ],
  exports: [PreviewTokensService, EntitlementsService],
})
export class InvitationsModule {}
