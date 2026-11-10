import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { CreateWeddingDto } from './dto/create-wedding.dto';
import { ListWeddingsDto } from './dto/list-weddings.dto';
import { SlugParamsDto } from './dto/slug-params.dto';
import { UpdateWeddingDto } from './dto/update-wedding.dto';
import { SlugAvailabilityEntity } from './entities/slug-availability.entity';
import {
  WeddingDetailEntity,
  WeddingEntity,
  WeddingListItemEntity,
} from './entities/wedding.entity';
import { WeddingsService } from './weddings.service';

@ApiTags('Weddings')
@Controller()
export class WeddingsController {
  constructor(private readonly weddings: WeddingsService) {}

  @Post('weddings')
  @ApiDoc({
    summary: 'Create a wedding from the wizard',
    description:
      'Sending the same draftId again returns the wedding already made from it.',
    status: 201,
    type: WeddingDetailEntity,
  })
  create(@CurrentUser('id') userId: string, @Body() dto: CreateWeddingDto) {
    return this.weddings.create(userId, dto);
  }

  @Get('weddings')
  @ApiDoc({
    summary: 'List my weddings, for the wedding switcher',
    description:
      'Upcoming by next event, then past ones, most recent first. Hidden weddings only with includeHidden=true.',
    type: WeddingListItemEntity,
    isArray: true,
  })
  list(@CurrentUser('id') userId: string, @Query() query: ListWeddingsDto) {
    return this.weddings.list(userId, query);
  }

  @Post('weddings/:id/hide')
  @ApiDoc({
    summary: 'Hide a wedding from my list',
    description:
      'Only your own list; it removes no one. GET /weddings?includeHidden=true still shows it.',
    status: 204,
    raw: true,
  })
  hide(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.weddings.setHidden(userId, id, true);
  }

  @Delete('weddings/:id/hide')
  @ApiDoc({
    summary: 'Show a hidden wedding in my list again',
    status: 204,
    raw: true,
  })
  unhide(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.weddings.setHidden(userId, id, false);
  }

  @Get('weddings/:id')
  @ApiDoc({
    summary: 'Get a wedding and its invitations',
    type: WeddingDetailEntity,
  })
  get(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.weddings.get(userId, id);
  }

  @Patch('weddings/:id')
  @ApiDoc({
    summary: 'Update wedding details',
    description:
      'Names, look and music reach guests at the next publish. A new slug keeps the old one working.',
    type: WeddingEntity,
  })
  update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWeddingDto,
  ) {
    return this.weddings.update(userId, id, dto);
  }

  @Get('slugs/:slug/available')
  @ApiDoc({ summary: 'Check a link name', type: SlugAvailabilityEntity })
  slugAvailability(@Param() { slug }: SlugParamsDto) {
    return this.weddings.slugAvailability(slug);
  }
}
