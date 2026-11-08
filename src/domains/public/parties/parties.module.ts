import { Module } from '@nestjs/common';
import { WeddingsModule } from '@domains/public/weddings/weddings.module';
import { PartiesController } from './parties.controller';
import { PartiesService } from './parties.service';
import { PartyApprovalsService } from './services/party-approvals.service';
import { PartyDuplicatesService } from './services/party-duplicates.service';
import { PartyImportService } from './services/party-import.service';

@Module({
  imports: [WeddingsModule],
  controllers: [PartiesController],
  providers: [
    PartiesService,
    PartyImportService,
    PartyDuplicatesService,
    PartyApprovalsService,
  ],
})
export class PartiesModule {}
