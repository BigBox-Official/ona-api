import { Controller, Get, Headers, Param, Query } from '@nestjs/common';
import { ApiHeader, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { ApiErrors } from '@common/decorators/api/api-errors.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { TimeHelpers } from '@utils/functions/time-utils';
import {
  eventLabel,
  guestContent,
  type InvitationKind,
} from '@ona-domain/invitation-content';
import { guestLinkNotFound } from '../rsvp/rsvp.service';
import {
  GuestPageEntity,
  GuestPageMovedEntity,
} from './entities/guest-page.entity';
import { GuestPagesService, type PageResult } from './guest-pages.service';

const PAGE_ERRORS = { 404: ['NOT_FOUND'], 429: ['TOO_MANY_REQUESTS'] };
const PAGE_TYPES = [GuestPageEntity, GuestPageMovedEntity];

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
      'If the wedding’s link name changed, answers `{ movedTo }` with the current one. After the retention purge, any token under the wedding’s link name answers its `ended` page with no guest name.',
    oneOf: PAGE_TYPES,
  })
  @ApiErrors(PAGE_ERRORS)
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
      'Without the unlock cookie, an invitation with "Code to open" answers `locked: true` and no content. After the event, every guest page answers `state: \'ended\'`: names, date and the thank-you only. A moved link name answers `{ movedTo }`.',
    oneOf: PAGE_TYPES,
  })
  @ApiErrors(PAGE_ERRORS)
  @ApiQuery({
    name: 'l',
    required: false,
    description: 'A group’s open link code, when the link has one',
  })
  @ApiHeader({
    name: 'cookie',
    required: false,
    description:
      'The unlock cookie, for an invitation with "Code to open". A browser sends it itself; a server that fetches for one must pass it on.',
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
  @ApiDoc({
    summary: 'An open-link guest’s edit link page',
    type: GuestPageEntity,
  })
  @ApiErrors(PAGE_ERRORS)
  async edit(@Param('editToken') editToken: string) {
    return toJson(await this.pages.edit(editToken));
  }

  @Get('preview/:invitationId')
  @Throttle(LIMIT)
  @ApiDoc({
    summary: 'A draft, for the builder’s preview',
    type: GuestPageEntity,
  })
  @ApiErrors(PAGE_ERRORS)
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
  const look = {
    nameA: page.snapshot.nameA,
    nameB: page.snapshot.nameB,
    nameStyle: page.snapshot.nameStyle,
    theme: page.snapshot.theme,
    palette: page.snapshot.palette,
  };
  return {
    ...page.data,
    greeting: page.greeting,
    closedMessage: page.closedMessage,
    og: page.og,
    // Nothing the code protects until it's unlocked; after the event, only
    // what the thank-you page shows (its date and message are in the data).
    invitation:
      page.state === 'ended'
        ? { ...look, emblem: page.snapshot.emblem }
        : page.locked
          ? look
          : {
              ...page.snapshot,
              event: {
                ...page.snapshot.event,
                label: eventLabel({
                  kind: page.snapshot.event.kind as InvitationKind,
                  name: page.snapshot.event.name,
                }),
              },
              content: guestContent(page.snapshot.content),
            },
  };
}
