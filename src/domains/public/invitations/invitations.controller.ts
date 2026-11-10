import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBody,
  ApiExtraModels,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { ApplyLookDto } from './dto/apply-look.dto';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import {
  InvitationContentDto,
  SECTION_DTOS,
} from './dto/invitation-content.dto';
import { SectionParamsDto } from './dto/section-params.dto';
import { UpdateInvitationDto } from './dto/update-invitation.dto';
import { ChecklistEntity } from './entities/checklist.entity';
import { DraftEntity } from './entities/draft.entity';
import { InvitationEntity } from './entities/invitation.entity';
import { PreviewTokenEntity } from './entities/preview-token.entity';
import { InvitationDraftsService } from './services/invitation-drafts.service';
import { InvitationsService } from './invitations.service';

const SECTION_SCHEMAS = Object.values(SECTION_DTOS);

@ApiTags('Invitations')
@Controller()
export class InvitationsController {
  constructor(
    private readonly invitations: InvitationsService,
    private readonly drafts: InvitationDraftsService,
  ) {}

  @Get('weddings/:id/invitations')
  @ApiDoc({
    summary: "List a wedding's invitations",
    type: InvitationEntity,
    isArray: true,
  })
  list(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
  ) {
    return this.invitations.list(userId, weddingId);
  }

  @Post('weddings/:id/invitations')
  @ApiDoc({
    summary: 'Add an invitation (event)',
    status: 201,
    type: InvitationEntity,
  })
  create(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Body() dto: CreateInvitationDto,
  ) {
    return this.invitations.create(userId, weddingId, dto);
  }

  @Post('weddings/:id/invitations/apply-look')
  @ApiDoc({
    summary: "Copy one invitation's look to every other invitation",
    description:
      'One transaction, so one Undo can put it back. Live invitations show the change after "Publish changes".',
    type: InvitationEntity,
    isArray: true,
  })
  applyLook(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Body() dto: ApplyLookDto,
  ) {
    return this.invitations.applyLook(userId, weddingId, dto);
  }

  @Get('invitations/:id')
  @ApiDoc({ summary: 'Get an invitation', type: InvitationEntity })
  get(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invitations.get(userId, id);
  }

  @Patch('invitations/:id')
  @ApiDoc({
    summary: 'Update event details and who can open it',
    description:
      'Event details reach guests at the next publish. Access applies straight away.',
    type: InvitationEntity,
  })
  update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInvitationDto,
  ) {
    return this.invitations.update(userId, id, dto);
  }

  @Delete('invitations/:id')
  @ApiDoc({ summary: 'Delete an invitation', status: 204, raw: true })
  async remove(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.invitations.remove(userId, id);
  }

  @Get('invitations/:id/draft')
  @ApiDoc({ summary: 'Get the draft', type: DraftEntity })
  getDraft(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.drafts.get(userId, id);
  }

  @Put('invitations/:id/draft')
  @ApiDoc({ summary: 'Replace the whole draft', type: DraftEntity })
  replaceDraft(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() content: InvitationContentDto,
  ) {
    return this.drafts.replace(userId, id, content);
  }

  @Patch('invitations/:id/draft/sections/:key')
  @ApiExtraModels(...SECTION_SCHEMAS)
  @ApiBody({
    description: "The section's full content, in the shape for its key",
    schema: {
      oneOf: SECTION_SCHEMAS.map((dto) => ({ $ref: getSchemaPath(dto) })),
    },
  })
  @ApiDoc({ summary: 'Replace one section of the draft', type: DraftEntity })
  replaceSection(
    @CurrentUser('id') userId: string,
    @Param() { id, key }: SectionParamsDto,
    // Validated in the service against the DTO for `key`.
    @Body() body: unknown,
  ) {
    return this.drafts.replaceSection(userId, id, key, body);
  }

  @Get('invitations/:id/checklist')
  @ApiDoc({
    summary: 'What stops a publish, and what to check',
    type: ChecklistEntity,
  })
  checklist(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.drafts.checklist(userId, id);
  }

  @Post('invitations/:id/publish')
  @ApiDoc({
    summary: 'Publish the draft',
    description:
      '422 PUBLISH_BLOCKED, with `blockers`, while the checklist has blockers.',
    type: InvitationEntity,
  })
  publish(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.drafts.publish(userId, id);
  }

  @Post('invitations/:id/preview-token')
  @ApiDoc({
    summary: 'Get a short-lived token to preview the draft',
    status: 201,
    type: PreviewTokenEntity,
  })
  previewToken(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.drafts.previewToken(userId, id);
  }
}
