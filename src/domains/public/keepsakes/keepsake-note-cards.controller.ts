import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { PartyInvitationParamsDto } from '@domains/public/parties/dto/party-params.dto';
import { TimeHelpers } from '@utils/functions/time-utils';
import { NoteCardDto } from './dto/note-card.dto';
import { NoteCardEntity } from './entities/note-card.entity';
import { KeepsakeNoteCardsService } from './keepsake-note-cards.service';

@ApiTags('Keepsake')
@Controller('parties/:id/invitations/:invitationId')
export class KeepsakeNoteCardsController {
  constructor(private readonly cards: KeepsakeNoteCardsService) {}

  @Post('note-image')
  @HttpCode(200)
  // Each one is a browser render on our side.
  @Throttle({ default: { limit: 60, ttl: TimeHelpers.hoursToMs(1) } })
  @ApiDoc({
    summary: 'A guest’s note as a picture to share',
    description:
      'Free. The note is the guest’s reply message on that event (`404 NOTE_NOT_FOUND` if there is none, it is waiting for approval or the guest was removed); anyone who can see the guest can make it (a helper only for their own guests and events), until the guest details are deleted. A 9 : 16 PNG in the invitation’s look, as base64: nothing is stored. `noteNames` signs it with the first name (default) or the full name. 60 an hour.',
    status: 200,
    type: NoteCardEntity,
  })
  make(
    @CurrentUser('id') userId: string,
    @Param() { id, invitationId }: PartyInvitationParamsDto,
    @Body() dto: NoteCardDto,
  ) {
    return this.cards.make(userId, id, invitationId, dto);
  }
}
