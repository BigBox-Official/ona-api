import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { TimeHelpers } from '@utils/functions/time-utils';
import { ActivityFilterDto } from './dto/activity-filter.dto';
import { BulkPartiesDto } from './dto/bulk-parties.dto';
import { CreatePartyDto } from './dto/create-party.dto';
import { CheckImportDto, ImportPartiesDto } from './dto/import-parties.dto';
import { MergePartyDto } from './dto/merge-party.dto';
import { PartyFilterDto } from './dto/party-filter.dto';
import { PartyInvitationParamsDto } from './dto/party-params.dto';
import { UpdatePartyDto } from './dto/update-party.dto';
import { ActivityEntity } from './entities/activity.entity';
import { BulkResultEntity } from './entities/bulk-result.entity';
import {
  ImportCheckEntity,
  ImportResultEntity,
} from './entities/import-result.entity';
import { DuplicatePairEntity } from './entities/duplicate-pair.entity';
import { PartyEntity } from './entities/party.entity';
import { PartiesService } from './parties.service';
import { PartyApprovalsService } from './services/party-approvals.service';
import { PartyDuplicatesService } from './services/party-duplicates.service';
import { PartyImportService } from './services/party-import.service';

@ApiTags('Guest book')
@Controller()
export class PartiesController {
  constructor(
    private readonly parties: PartiesService,
    private readonly importer: PartyImportService,
    private readonly duplicates: PartyDuplicatesService,
    private readonly approvals: PartyApprovalsService,
  ) {}

  @Post('parties/:id/approve')
  @ApiDoc({
    summary: 'Approve a guest waiting for the couple’s OK',
    description:
      'A contributor’s guest (their link starts working) or an open-link reply (it starts counting).',
    type: PartyEntity,
  })
  approve(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.approvals.approve(userId, id);
  }

  @Post('parties/:id/decline-approval')
  @ApiDoc({
    summary: 'Turn down a guest waiting for approval',
    description: 'The party is removed; it can be restored like any removal.',
    status: 204,
  })
  declineApproval(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.approvals.decline(userId, id);
  }

  @Get('weddings/:id/duplicates')
  @ApiDoc({
    summary: 'Possible duplicates to review',
    description:
      'Same phone or email as an earlier party. Never merged automatically.',
    type: DuplicatePairEntity,
    isArray: true,
  })
  listDuplicates(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
  ) {
    return this.duplicates.list(userId, weddingId);
  }

  @Post('parties/:id/keep-both')
  @ApiDoc({
    summary: 'Not a duplicate: keep both',
    description: 'The two are never flagged against each other again.',
    type: PartyEntity,
  })
  keepBoth(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.duplicates.keepBoth(userId, id);
  }

  @Post('parties/:id/merge')
  @ApiDoc({
    summary: 'Merge this party into another',
    description:
      'This party is removed. For an event both were invited to, the record that replied survives (the latest reply if both did).',
    type: PartyEntity,
  })
  merge(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MergePartyDto,
  ) {
    return this.duplicates.merge(userId, id, dto.intoId);
  }

  @Get('weddings/:id/parties')
  @ApiDoc({
    summary: 'List guests',
    description:
      'Filters combine. With `invitation`, only parties invited to that event, and statuses for that event.',
    type: PartyEntity,
    isPaginated: true,
  })
  list(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Query() filter: PartyFilterDto,
  ) {
    return this.parties.list(userId, weddingId, filter);
  }

  @Post('weddings/:id/parties')
  @ApiDoc({ summary: 'Add a guest', status: 201, type: PartyEntity })
  create(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Body() dto: CreatePartyDto,
  ) {
    return this.parties.create(userId, weddingId, dto);
  }

  @Post('weddings/:id/parties/import/check')
  @HttpCode(200)
  @Throttle({ default: { limit: 300, ttl: TimeHelpers.hoursToMs(1) } })
  @ApiDoc({
    summary: 'Check guests before importing',
    description:
      'Adds nothing. Each of up to 2,000 rows comes back ok, needs-fix (with the field and what to do) or duplicate (the party already on the list). Rows may have no name. Contributors only match their own guests.',
    type: ImportCheckEntity,
  })
  checkImport(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Body() dto: CheckImportDto,
  ) {
    return this.importer.check(userId, weddingId, dto);
  }

  @Post('weddings/:id/parties/import')
  @Throttle({ default: { limit: 20, ttl: TimeHelpers.hoursToMs(1) } })
  @ApiDoc({
    summary: 'Add guests in bulk',
    description:
      'Up to 2,000 rows. Each comes back added, needs-fix or duplicate. Retrying with the same importId adds nothing twice.',
    status: 201,
    type: ImportResultEntity,
  })
  import(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Body() dto: ImportPartiesDto,
  ) {
    return this.importer.import(userId, weddingId, dto);
  }

  @Post('weddings/:id/parties/bulk')
  @ApiDoc({
    summary: 'Act on selected guests',
    description:
      'Mark sent, unmark sent, invite to an event, remove or restore.',
    type: BulkResultEntity,
    status: 200,
  })
  bulk(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Body() dto: BulkPartiesDto,
  ) {
    return this.parties.bulk(userId, weddingId, dto);
  }

  @Get('parties/:id')
  @ApiDoc({ summary: 'Get a guest', type: PartyEntity })
  get(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.parties.get(userId, id);
  }

  @Patch('parties/:id')
  @ApiDoc({
    summary: 'Edit a guest',
    description:
      "Taking the party off an event they've replied to needs removeReplies: true, or it gets 409 REMOVES_REPLIES listing them.",
    type: PartyEntity,
  })
  update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePartyDto,
  ) {
    return this.parties.update(userId, id, dto);
  }

  @Delete('parties/:id')
  @ApiDoc({ summary: 'Remove a guest (can be undone)', status: 204 })
  remove(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.parties.remove(userId, id);
  }

  @Post('parties/:id/restore')
  @ApiDoc({ summary: 'Undo removing a guest', status: 200, type: PartyEntity })
  restore(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.parties.restore(userId, id);
  }

  @Post('parties/:id/invitations/:invitationId/sent')
  @ApiDoc({ summary: 'Mark the link sent', status: 200, type: PartyEntity })
  markSent(
    @CurrentUser('id') userId: string,
    @Param() { id, invitationId }: PartyInvitationParamsDto,
  ) {
    return this.parties.markSent(userId, id, invitationId, true);
  }

  @Delete('parties/:id/invitations/:invitationId/sent')
  @ApiDoc({ summary: 'Undo marking the link sent', type: PartyEntity })
  unmarkSent(
    @CurrentUser('id') userId: string,
    @Param() { id, invitationId }: PartyInvitationParamsDto,
  ) {
    return this.parties.markSent(userId, id, invitationId, false);
  }

  @Get('parties/:id/activity')
  @ApiDoc({
    summary: "A guest's activity log",
    type: ActivityEntity,
    isPaginated: true,
  })
  activity(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() filter: ActivityFilterDto,
  ) {
    return this.parties.activity(userId, id, filter);
  }
}
