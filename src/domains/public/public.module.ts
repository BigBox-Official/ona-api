import { Module } from '@nestjs/common';
import { DashboardModule } from './dashboard/dashboard.module';
import { ExportsModule } from './exports/exports.module';
import { InvitationsModule } from './invitations/invitations.module';
import { LiveModule } from './live/live.module';
import { MembersModule } from './members/members.module';
import { MusicModule } from './music/music.module';
import { OpenLinksModule } from './open-links/open-links.module';
import { PartiesModule } from './parties/parties.module';
import { WeddingsModule } from './weddings/weddings.module';

@Module({
  imports: [
    WeddingsModule,
    InvitationsModule,
    MusicModule,
    PartiesModule,
    OpenLinksModule,
    DashboardModule,
    ExportsModule,
    LiveModule,
    MembersModule,
  ],
})
export class PublicModule {}
