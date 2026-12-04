import { Module } from '@nestjs/common';
import { InvitationsModule } from '@domains/public/invitations/invitations.module';
import { MembersModule } from '@domains/public/members/members.module';
import { HelperInviteController } from './helpers/helper-invite.controller';
import { InviteAssetsService } from './invite-render/invite-assets.service';
import { InviteRenderController } from './invite-render/invite-render.controller';
import { GuestPagesController } from './pages/guest-pages.controller';
import { GuestPagesService } from './pages/guest-pages.service';
import { GuestLinksService } from './links/guest-links.service';
import { UnlockService } from './links/unlock.service';
import { OpenedService } from './rsvp/opened.service';
import { RsvpController } from './rsvp/rsvp.controller';
import { RsvpService } from './rsvp/rsvp.service';
import { ItunesCatalogue } from './songs/providers/itunes.catalogue';
import { SongCatalogue } from './songs/providers/song-provider';
import { SongsController } from './songs/songs.controller';
import { SongsService } from './songs/songs.service';

/**
 * Everything a guest reaches without an account: the invite pages, replies,
 * the opened beacon, unlocking a code, song search and a helper invite's card.
 */
@Module({
  imports: [InvitationsModule, MembersModule],
  controllers: [
    InviteRenderController,
    GuestPagesController,
    RsvpController,
    SongsController,
    HelperInviteController,
  ],
  providers: [
    GuestLinksService,
    UnlockService,
    RsvpService,
    OpenedService,
    InviteAssetsService,
    GuestPagesService,
    SongsService,
    { provide: SongCatalogue, useClass: ItunesCatalogue },
  ],
})
export class GuestModule {}
