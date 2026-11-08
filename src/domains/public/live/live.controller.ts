import {
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import type { AuthUser } from '@utils/types/auth-user.type';
import { LiveTicketGuard, type LiveRequest } from './live-ticket.guard';
import { LiveService, type Ticket } from './live.service';

@ExposeSwagger()
export class LiveTicketEntity {
  @ApiProperty({
    description: 'Single use, for `GET /weddings/:id/live?ticket=`',
  })
  ticket!: string;

  @ApiProperty({ type: 'string', format: 'date-time' })
  expiresAt!: Date;
}

@ApiTags('Dashboard')
@Controller('weddings/:id')
export class LiveController {
  constructor(private readonly live: LiveService) {}

  @Post('live-ticket')
  @ApiDoc({
    summary: 'A one-minute ticket for the live channel',
    status: 200,
    type: LiveTicketEntity,
  })
  ticket(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) weddingId: string,
  ) {
    return this.live.ticket(user, weddingId);
  }

  /** Signed in by the ticket, since EventSource can't send headers. */
  @IsPublic()
  @SkipThrottle()
  @UseGuards(LiveTicketGuard)
  @Sse('live')
  @ApiDoc({
    summary: 'Live updates (server-sent events)',
    description:
      'Events: `rsvp.updated`, `party.opened`, `party.added`, `approval.pending`, and `ping` every 25 seconds. Ids and counts only; refetch what you show.',
    raw: true,
  })
  stream(@Req() request: LiveRequest) {
    return this.live.stream(request.liveTicket as Ticket);
  }
}
