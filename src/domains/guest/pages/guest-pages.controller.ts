import { Controller, Get, Headers, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { TimeHelpers } from '@utils/functions/time-utils';
import { guestLinkNotFound } from '../rsvp/rsvp.service';
import { GuestPagesService, type PageResult } from './guest-pages.service';

const LIMIT = { default: { limit: 120, ttl: TimeHelpers.minuteToMs(1) } };

/**
 * The guest pages as JSON, for a front end hosted apart from this API (a
 * Next.js app, say). Same checks and answers as the server-rendered pages:
 * a link that leads nowhere is a 404, whatever the reason. Paths with a token
 * are in Observe's `UNTRACED_PATHS`.
 */
@ApiTags('Guests')
@IsPublic()
@Controller('public/pages')
export class GuestPagesController {
  constructor(private readonly pages: GuestPagesService) {}

  @Get('personal/:weddingSlug/:token')
  @Throttle(LIMIT)
  @ApiDoc({
    summary: 'A personal link’s page',
    description:
      'If the wedding’s link name changed, answers `{ movedTo }` with the current one.',
  })
  async personal(
    @Param('weddingSlug') weddingSlug: string,
    @Param('token') token: string,
  ) {
    return toJson(await this.pages.personal(weddingSlug, token));
  }

  @Get('open/:weddingSlug/:invitationSlug')
  @Throttle(LIMIT)
  @ApiDoc({
    summary: 'An open link’s page',
    description:
      'Without the unlock cookie, an invitation with "Code to open" answers `locked: true` and no content.',
  })
  async open(
    @Param('weddingSlug') weddingSlug: string,
    @Param('invitationSlug') invitationSlug: string,
    @Query('l') code?: string,
    @Headers('cookie') cookies?: string,
  ) {
    return toJson(
      await this.pages.open(
        weddingSlug,
        invitationSlug,
        typeof code === 'string' ? code : undefined,
        cookies,
      ),
    );
  }

  @Get('edit/:editToken')
  @Throttle(LIMIT)
  @ApiDoc({ summary: 'An open-link guest’s edit link page' })
  async edit(@Param('editToken') editToken: string) {
    return toJson(await this.pages.edit(editToken));
  }

  @Get('preview/:invitationId')
  @Throttle(LIMIT)
  @ApiDoc({ summary: 'A draft, for the builder’s preview' })
  async preview(
    @Param('invitationId') invitationId: string,
    @Query('t') token?: string,
  ) {
    if (!/^[0-9a-f-]{36}$/i.test(invitationId) || typeof token !== 'string') {
      throw guestLinkNotFound();
    }
    return toJson(await this.pages.preview(invitationId, token));
  }
}

function toJson(result: PageResult) {
  if (!result) throw guestLinkNotFound();
  if ('movedTo' in result) return { movedTo: result.movedTo };
  const { page } = result;
  return {
    ...page.data,
    greeting: page.greeting,
    closedMessage: page.closedMessage,
    // Nothing the code protects until it's unlocked.
    invitation: page.locked
      ? {
          nameA: page.snapshot.nameA,
          nameB: page.snapshot.nameB,
          nameStyle: page.snapshot.nameStyle,
          theme: page.snapshot.theme,
          palette: page.snapshot.palette,
        }
      : page.snapshot,
  };
}
