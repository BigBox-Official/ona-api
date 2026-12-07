import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { ApiErrors } from '@common/decorators/api/api-errors.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import {
  inviteNotWorking,
  MembersService,
} from '@domains/public/members/members.service';
import { TimeHelpers } from '@utils/functions/time-utils';
import { HelperInviteCardEntity } from './entities/helper-invite-card.entity';

const INVITE_TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

/**
 * What a helper's invite link shows the guest app before they sign in. It is
 * the couple's `GET /public/helpers/:token` cut down to the couple's names, the
 * helper's first name and the events, so the guest document carries nothing
 * about roles, phone numbers or a contributor's limits. The path sits under
 * `/public/helpers/`, which Observe already leaves out (the token is the
 * credential).
 */
@ApiTags('Guests')
@IsPublic()
@Controller('public/helpers')
export class HelperInviteController {
  constructor(private readonly members: MembersService) {}

  @Get(':token/card')
  @Throttle({ default: { limit: 30, ttl: TimeHelpers.minuteToMs(1) } })
  @ApiDoc({
    summary: 'What a helper’s invite link shows, before they sign in',
    description:
      'An unknown, spent, expired or malformed token is the same `404 NOT_FOUND` whatever the reason.',
    type: HelperInviteCardEntity,
  })
  @ApiErrors({ 404: ['NOT_FOUND'], 429: ['TOO_MANY_REQUESTS'] })
  async card(@Param('token') token: string): Promise<HelperInviteCardEntity> {
    if (!INVITE_TOKEN.test(token)) throw inviteNotWorking();
    const landing = await this.members.landing(token);
    if (landing.state !== 'open') throw inviteNotWorking();
    return {
      nameA: landing.nameA,
      nameB: landing.nameB,
      firstName: landing.name?.trim().split(/\s+/)[0] || null,
      events: (landing.events ?? []).map(({ label, date }) => ({
        label,
        date,
      })),
    };
  }
}
