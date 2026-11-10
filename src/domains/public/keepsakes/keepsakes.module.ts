import { Module } from '@nestjs/common';
import { InvitationsModule } from '@domains/public/invitations/invitations.module';
import { WeddingsModule } from '@domains/public/weddings/weddings.module';
import { KeepsakesController } from './keepsakes.controller';
import { KeepsakesService } from './keepsakes.service';

@Module({
  imports: [WeddingsModule, InvitationsModule],
  controllers: [KeepsakesController],
  providers: [KeepsakesService],
  exports: [KeepsakesService],
})
export class KeepsakesModule {}
