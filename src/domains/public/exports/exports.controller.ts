import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { TimeHelpers } from '@utils/functions/time-utils';
import { ExportQueryDto } from './dto/export-query.dto';
import { ExportsService } from './exports.service';

@ApiTags('Dashboard')
@Controller('weddings/:id')
export class ExportsController {
  constructor(private readonly exports: ExportsService) {}

  @Get('export')
  @Throttle({ default: { limit: 30, ttl: TimeHelpers.hoursToMs(1) } })
  @ApiDoc({
    summary: 'Download a CSV export',
    description:
      'Streamed. The guest-list presets include phone numbers and emails; every export is logged with who ran it.',
    raw: true,
  })
  async export(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Query() query: ExportQueryDto,
  ) {
    const { filename, stream } = await this.exports.export(
      userId,
      weddingId,
      query,
    );
    return new StreamableFile(stream, {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${filename}"`,
    });
  }
}
