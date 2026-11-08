import {
  Body,
  Controller,
  Get,
  Headers,
  Ip,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { TimeHelpers } from '@utils/functions/time-utils';
import { GuestLinksService } from '../links/guest-links.service';
import { UnlockService } from '../links/unlock.service';
import {
  EditTokenParamsDto,
  OpenedBeaconDto,
  UnlockDto,
} from './dto/guest-actions.dto';
import { GuestReplyDto } from './dto/guest-reply.dto';
import { GuestReplyEntity } from './entities/guest-reply.entity';
import { OpenedService } from './opened.service';
import { guestLinkNotFound, RsvpService } from './rsvp.service';

const perMinute = (limit: number) => ({
  default: { limit, ttl: TimeHelpers.minuteToMs(1) },
});

/** What the invite page calls. No account: the link is the credential. */
@ApiTags('Guests')
@IsPublic()
@Controller('public')
export class RsvpController {
  constructor(
    private readonly rsvp: RsvpService,
    private readonly opened: OpenedService,
    private readonly links: GuestLinksService,
    private readonly unlock: UnlockService,
  ) {}

  @Post('opened')
  @Throttle(perMinute(30))
  @ApiDoc({
    summary: 'Record that a guest opened their invitation',
    description:
      'Sent by the invite page after it renders. Crawlers and signed-in hosts are ignored. Always 204.',
    status: 204,
  })
  async openedBeacon(
    @Body() dto: OpenedBeaconDto,
    @Headers('user-agent') userAgent?: string,
    @Headers('authorization') authorization?: string,
  ): Promise<void> {
    await this.opened.record(dto, { userAgent, authorization });
  }

  @Post('rsvp')
  @Throttle(perMinute(20))
  @ApiDoc({
    summary: 'Send or change a reply',
    description:
      'Send `token` (personal link), `openLinkCode` (a new reply through an open link) or `editToken` (an open-link guest changing their reply).',
    status: 200,
    type: GuestReplyEntity,
  })
  reply(@Body() dto: GuestReplyDto, @Headers('cookie') cookies?: string) {
    return this.rsvp.reply(dto, cookies);
  }

  @Get('rsvp/:editToken')
  @Throttle(perMinute(30))
  @ApiDoc({
    summary: "An open-link guest's reply, from their edit link",
    type: GuestReplyEntity,
  })
  byEditToken(@Param() { editToken }: EditTokenParamsDto) {
    return this.rsvp.byEditToken(editToken);
  }

  @Post('unlock')
  @Throttle(perMinute(20))
  @ApiDoc({
    summary: 'Open an invitation that needs a code',
    description:
      'Sets a cookie for that invitation. Personal links never need it.',
    status: 204,
  })
  async unlockInvitation(
    @Body() dto: UnlockDto,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: NodeResponse,
  ): Promise<void> {
    const invitation = await this.links.invitationById(dto.invitationId);
    if (!invitation) throw guestLinkNotFound();
    res.setHeader(
      'Set-Cookie',
      await this.unlock.unlock(invitation, dto.code, ip),
    );
  }
}
