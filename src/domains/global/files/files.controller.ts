import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { RawResponse } from '@common/decorators/raw-response/raw-response.decorator';
import { FileStorage } from '@shared/storage/file-storage';
import { LocalFileStorage } from '@shared/storage/local-file-storage';
import { TimeHelpers } from '@utils/functions/time-utils';

const str = (value: unknown) => (typeof value === 'string' ? value : '');

/**
 * Downloads for `LocalFileStorage`'s signed links (development). With R2 or
 * Supabase the links point at the provider and this answers 404. The link is
 * the credential: no sign-in, so it opens in a share sheet or browser.
 */
@ApiExcludeController()
@IsPublic()
@RawResponse()
@Controller('files')
export class FilesController {
  constructor(private readonly storage: FileStorage) {}

  @Get(':key')
  @Throttle({ default: { limit: 60, ttl: TimeHelpers.minuteToMs(1) } })
  async download(
    @Param('key') key: string,
    @Query() query: Record<string, unknown>,
    @Res() res: NodeResponse,
  ) {
    const file =
      this.storage instanceof LocalFileStorage
        ? await this.storage.open(
            key,
            str(query.expires),
            str(query.filename),
            str(query.signature),
          )
        : null;
    if (!file) {
      res.writeHead(404, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end('This link has expired. Make the keepsake again in the app.');
      return;
    }
    const ascii = file.filename.replace(/[^\w.-]/g, '_');
    res.writeHead(200, {
      'Content-Type': file.contentType,
      'Content-Length': file.body.length,
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      // Guests' names: never in a shared cache.
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
    });
    res.end(file.body);
  }
}
