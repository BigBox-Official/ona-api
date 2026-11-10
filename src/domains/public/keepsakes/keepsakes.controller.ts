import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { CreateKeepsakeDto } from './dto/create-keepsake.dto';
import { KeepsakeEntity } from './entities/keepsake.entity';
import { KeepsakesService } from './keepsakes.service';

@ApiTags('Keepsake')
@Controller('weddings/:id/keepsakes')
export class KeepsakesController {
  constructor(private readonly keepsakes: KeepsakesService) {}

  @Post()
  @HttpCode(202)
  @ApiDoc({
    summary: 'Make the guest book keepsake (PDF)',
    description:
      'Owner and co-hosts, until guest details are deleted (410 KEEPSAKE_UNAVAILABLE after). 5 a day per wedding. Names, notes and songs only. Poll GET …/keepsakes/:jobId until ready.',
    status: 202,
    type: KeepsakeEntity,
  })
  request(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Body() dto: CreateKeepsakeDto,
  ) {
    return this.keepsakes.request(userId, weddingId, dto);
  }

  @Get(':jobId')
  @ApiDoc({
    summary: 'A keepsake’s progress, and its download link once ready',
    type: KeepsakeEntity,
  })
  status(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Param('jobId', ParseUUIDPipe) jobId: string,
  ) {
    return this.keepsakes.status(userId, weddingId, jobId);
  }
}
