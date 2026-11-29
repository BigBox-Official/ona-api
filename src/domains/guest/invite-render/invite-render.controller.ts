import {
  Controller,
  Get,
  Headers,
  Param,
  Query,
  Res,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { RawResponse } from '@common/decorators/raw-response/raw-response.decorator';
import { LoggerService } from '@shared/logger/logger.service';
import { AllowedOrigins } from '@utils/cors/allowedOrigins';
import { TimeHelpers } from '@utils/functions/time-utils';
import { InviteAssetsService } from './invite-assets.service';
import {
  GuestPagesService,
  type PageKind,
  type PageResult,
} from '../pages/guest-pages.service';
import { invitePage } from './template/invite-page';
import { MembersService } from '@domains/public/members/members.service';
import { CustomConfigService } from '@shared/config/config.service';
import {
  helperInvitePage,
  LINK_NOT_WORKING,
  SERVER_TROUBLE,
} from './template/status-page';
import { Constants } from '@utils/constants/constants';

/** A venue's guests can share one address, so pages get more room than the API. */
const PAGE_LIMIT = { default: { limit: 300, ttl: TimeHelpers.minuteToMs(1) } };

const CACHE: Record<PageKind | 'status', string> = {
  // Holds the guest's name and reply: never in a shared cache, never stale.
  personal: 'private, no-store',
  // The same for everyone with the link. Purged on publish once a CDN is in front.
  open: `public, max-age=${TimeHelpers.minutesToSeconds(1)}`,
  preview: 'no-store',
  status: 'no-store',
};

function contentSecurityPolicy(
  kind: PageKind | 'status',
  mediaOrigins: string[],
) {
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "img-src 'self' data:",
    "connect-src 'self'",
    `media-src ${mediaOrigins.length ? mediaOrigins.join(' ') : "'none'"}`,
    "base-uri 'none'",
    "form-action 'none'",
    // The web builder shows previews in an iframe; nothing else may frame a guest page.
    `frame-ancestors ${kind === 'preview' ? AllowedOrigins.join(' ') : "'none'"}`,
  ].join('; ');
}

/**
 * The guest pages, server-rendered. Kept apart from the API controllers: these
 * answer HTML, and every way a link can fail looks the same to the guest.
 */
@ApiExcludeController()
@IsPublic()
@RawResponse()
@Controller({ version: VERSION_NEUTRAL })
export class InviteRenderController {
  constructor(
    private readonly pages: GuestPagesService,
    private readonly assets: InviteAssetsService,
    private readonly logger: LoggerService,
    private readonly members: MembersService,
    private readonly config: CustomConfigService,
  ) {}

  @Get('h/:token')
  @Throttle(PAGE_LIMIT)
  async helperInvite(@Param('token') token: string, @Res() res: NodeResponse) {
    if (!/^[\w-]{16,64}$/.test(token)) {
      this.write(res, 404, 'status', LINK_NOT_WORKING, []);
      return;
    }
    let landing;
    try {
      landing = await this.members.landing(token);
    } catch {
      this.write(res, 404, 'status', LINK_NOT_WORKING, []);
      return;
    }
    const couple = `${landing.nameA} & ${landing.nameB}`;
    const contributor = landing.role === 'contributor';
    const body = helperInvitePage({
      title: contributor
        ? `Help with ${couple}'s guest list`
        : `Join ${couple}'s wedding on ${Constants.APP_NAME}`,
      description: contributor
        ? `${landing.name ?? 'You'}, you've been asked to add your guests. No app needed.`
        : `${landing.name ?? 'You'}, you've been invited to help plan the wedding.`,
      appUrl: `${this.config.env.appBaseUrl}/h/${token}`,
    });
    this.write(res, 200, 'status', body, []);
  }

  @Get('i/:weddingSlug/p/:token')
  @Throttle(PAGE_LIMIT)
  personal(
    @Param('weddingSlug') weddingSlug: string,
    @Param('token') token: string,
    @Res() res: NodeResponse,
  ) {
    return this.send(
      res,
      () => this.pages.personal(weddingSlug, token),
      (slug) => `/i/${slug}/p/${token}`,
    );
  }

  @Get('i/:weddingSlug/:invitationSlug')
  @Throttle(PAGE_LIMIT)
  open(
    @Param('weddingSlug') weddingSlug: string,
    @Param('invitationSlug') invitationSlug: string,
    @Res() res: NodeResponse,
    @Query('l') code?: string,
    @Headers('cookie') cookies?: string,
  ) {
    const linkCode = typeof code === 'string' ? code : undefined;
    return this.send(
      res,
      () => this.pages.open(weddingSlug, invitationSlug, linkCode, cookies),
      (slug) =>
        `/i/${slug}/${invitationSlug}${linkCode ? `?l=${encodeURIComponent(linkCode)}` : ''}`,
    );
  }

  @Get('r/:editToken')
  @Throttle(PAGE_LIMIT)
  edit(@Param('editToken') editToken: string, @Res() res: NodeResponse) {
    return this.send(res, () => this.pages.edit(editToken));
  }

  @Get('preview/:invitationId')
  @Throttle(PAGE_LIMIT)
  preview(
    @Param('invitationId') invitationId: string,
    @Res() res: NodeResponse,
    @Query('t') token?: string,
  ) {
    return this.send(res, async () =>
      /^[0-9a-f-]{36}$/i.test(invitationId) && typeof token === 'string'
        ? this.pages.preview(invitationId, token)
        : null,
    );
  }

  @Get('assets/invite/:file')
  @SkipThrottle()
  asset(@Param('file') file: string, @Res() res: NodeResponse) {
    const bytes = this.assets.file(file);
    if (!bytes) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/javascript; charset=utf-8',
      'Cache-Control': `public, max-age=${TimeHelpers.yearsToSeconds(1)}, immutable`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Length': bytes.length,
    });
    res.end(bytes);
  }

  private async send(
    res: NodeResponse,
    render: () => Promise<PageResult>,
    movedUrl: (weddingSlug: string) => string = () => '',
  ) {
    let result: PageResult;
    try {
      result = await render();
    } catch (error) {
      this.logger.error(
        `Guest page failed: ${(error as Error).message}`,
        (error as Error).stack,
        InviteRenderController.name,
      );
      this.write(res, 500, 'status', SERVER_TROUBLE, []);
      return;
    }

    if (!result) {
      this.write(res, 404, 'status', LINK_NOT_WORKING, []);
    } else if ('movedTo' in result) {
      res.writeHead(301, {
        Location: movedUrl(result.movedTo),
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
      });
      res.end();
    } else {
      const { page } = result;
      const body = invitePage({
        ...page,
        assets: { css: this.assets.css, script: this.assets.script },
      });
      this.write(res, 200, page.kind, body, page.mediaOrigins);
    }
  }

  private write(
    res: NodeResponse,
    status: number,
    kind: PageKind | 'status',
    body: string,
    mediaOrigins: string[],
  ) {
    res.writeHead(status, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': CACHE[kind],
      'Content-Security-Policy': contentSecurityPolicy(kind, mediaOrigins),
      // Personal and edit links carry a credential: never send it on to fonts or maps.
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
      ...(kind === 'open' && { Vary: 'Cookie' }),
    });
    res.end(body);
  }
}
