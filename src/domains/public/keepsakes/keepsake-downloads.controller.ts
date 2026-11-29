import { Controller, Get, Header, Param } from '@nestjs/common';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsString } from 'class-validator';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { TimeHelpers } from '@utils/functions/time-utils';
import { KeepsakesService } from './keepsakes.service';

export class KeepsakeDownloadParamsDto {
  @ApiProperty({ description: "The code from a keepsake's `shareUrl`" })
  @IsString()
  code!: string;
}

@ExposeSwagger()
export class KeepsakeDownloadEntity {
  @ApiProperty({
    description: 'A fresh signed download link, good for 10 minutes at most',
  })
  url!: string;

  @ApiProperty({ example: 'tolu-marco-guest-book.pdf' })
  filename!: string;

  @ApiProperty({ type: 'string', format: 'date-time' })
  expiresAt!: Date;
}

/** The shareable keepsake link: no sign-in, the code is the credential. */
@ApiTags('Keepsake')
@IsPublic()
@Controller('public/keepsake-downloads')
export class KeepsakeDownloadsController {
  constructor(private readonly keepsakes: KeepsakesService) {}

  @Get(':code')
  @Throttle({ default: { limit: 30, ttl: TimeHelpers.minuteToMs(1) } })
  @Header('Cache-Control', 'no-store')
  @ApiDoc({
    summary: 'Open a shared keepsake link',
    description:
      'No sign-in: the code from `shareUrl` is the credential. Returns a fresh signed download link and the file name, nothing about the wedding. `404 NOT_FOUND` for an unknown or malformed code; `410 KEEPSAKE_EXPIRED` once the download window is over or the file is deleted (the message can be shown as it is).',
    type: KeepsakeDownloadEntity,
  })
  resolve(@Param() { code }: KeepsakeDownloadParamsDto) {
    return this.keepsakes.resolveShare(code);
  }
}
