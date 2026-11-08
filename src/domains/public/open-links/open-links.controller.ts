import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { CreateOpenLinkDto, UpdateOpenLinkDto } from './dto/open-link.dto';
import { OpenLinkEntity } from './entities/open-link.entity';
import { OpenLinksService } from './open-links.service';

@ApiTags('Open links')
@Controller()
export class OpenLinksController {
  constructor(private readonly links: OpenLinksService) {}

  @Get('invitations/:id/open-links')
  @ApiDoc({
    summary: "List an invitation's open links",
    description: 'The main link (the bare invitation URL) comes first.',
    type: OpenLinkEntity,
    isArray: true,
  })
  list(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) invitationId: string,
  ) {
    return this.links.list(userId, invitationId);
  }

  @Post('invitations/:id/open-links')
  @ApiDoc({
    summary: 'Add an open link for a group',
    status: 201,
    type: OpenLinkEntity,
  })
  create(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) invitationId: string,
    @Body() dto: CreateOpenLinkDto,
  ) {
    return this.links.create(userId, invitationId, dto);
  }

  @Patch('open-links/:id')
  @ApiDoc({ summary: 'Change or pause an open link', type: OpenLinkEntity })
  update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOpenLinkDto,
  ) {
    return this.links.update(userId, id, dto);
  }

  @Delete('open-links/:id')
  @ApiDoc({ summary: 'Delete an open link', status: 204 })
  remove(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.links.remove(userId, id);
  }
}
