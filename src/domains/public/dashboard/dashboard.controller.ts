import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { DashboardFilterDto } from './dto/dashboard-filter.dto';
import {
  DietaryListEntity,
  HeadcountEntity,
  MessageEntity,
  SongRequestGroupEntity,
} from './entities/lists.entity';
import { SummaryEntity } from './entities/summary.entity';
import { ListsService } from './services/lists.service';
import { SummaryService } from './services/summary.service';

@ApiTags('Dashboard')
@Controller('weddings/:id')
export class DashboardController {
  constructor(
    private readonly summaries: SummaryService,
    private readonly lists: ListsService,
  ) {}

  @Get('summary')
  @ApiDoc({
    summary: 'Home: event cards, needs attention, latest replies',
    description:
      'With `invitation`, only that event. A single event’s "awaiting" tile is `awaiting + opened`.',
    type: SummaryEntity,
  })
  summary(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Query() { invitation }: DashboardFilterDto,
  ) {
    return this.summaries.summary(userId, weddingId, invitation);
  }

  @Get('lists/dietary')
  @ApiDoc({
    summary: 'Dietary needs of everyone coming, grouped',
    type: DietaryListEntity,
  })
  dietary(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Query() { invitation }: DashboardFilterDto,
  ) {
    return this.lists.dietary(userId, weddingId, invitation);
  }

  @Get('lists/songs')
  @ApiDoc({
    summary: 'Song requests, repeats counted',
    type: SongRequestGroupEntity,
    isArray: true,
  })
  songs(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Query() { invitation }: DashboardFilterDto,
  ) {
    return this.lists.songs(userId, weddingId, invitation);
  }

  @Get('lists/messages')
  @ApiDoc({
    summary: 'Notes from guests, newest first',
    type: MessageEntity,
    isArray: true,
  })
  messages(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Query() { invitation }: DashboardFilterDto,
  ) {
    return this.lists.messages(userId, weddingId, invitation);
  }

  @Get('lists/headcount')
  @ApiDoc({
    summary: 'Adults, children and sides, per event',
    type: HeadcountEntity,
    isArray: true,
  })
  headcount(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Query() { invitation }: DashboardFilterDto,
  ) {
    return this.lists.headcount(userId, weddingId, invitation);
  }
}
