import { Module } from '@nestjs/common';
import { WeddingsModule } from '@domains/public/weddings/weddings.module';
import {
  HelperLandingController,
  MembersController,
} from './members.controller';
import { MembersService } from './members.service';
import { InviteCodeLookups } from './utils/invite-code-lookups.service';

@Module({
  imports: [WeddingsModule],
  controllers: [MembersController, HelperLandingController],
  providers: [MembersService, InviteCodeLookups],
  exports: [MembersService],
})
export class MembersModule {}
