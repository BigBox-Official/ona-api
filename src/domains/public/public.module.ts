import { Module } from '@nestjs/common';
import { DashboardModule } from './dashboard/dashboard.module';
import { ExportsModule } from './exports/exports.module';
import { InvitationsModule } from './invitations/invitations.module';
import { KeepsakesModule } from './keepsakes/keepsakes.module';
import { RealtimeModule } from './realtime/realtime.module';
import { MembersModule } from './members/members.module';
import { MusicModule } from './music/music.module';
import { OpenLinksModule } from './open-links/open-links.module';
import { PartiesModule } from './parties/parties.module';
import { WeddingsModule } from './weddings/weddings.module';

/** Also the API docs' list: these routes go in the app document. */
export const PUBLIC_MODULES = [
  WeddingsModule,
  InvitationsModule,
  MusicModule,
  PartiesModule,
  OpenLinksModule,
  DashboardModule,
  ExportsModule,
  RealtimeModule,
  MembersModule,
  KeepsakesModule,
];

@Module({ imports: PUBLIC_MODULES })
export class PublicModule {}
