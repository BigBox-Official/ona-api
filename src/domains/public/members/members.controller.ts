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
import { Throttle } from '@nestjs/throttler';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { TimeHelpers } from '@utils/functions/time-utils';
import { InviteMemberDto } from './dto/invite-member.dto';
import { InviteTokenParamsDto, JoinDto } from './dto/join.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import {
  HelperLandingEntity,
  JoinedEntity,
  MemberEntity,
  MemberInviteEntity,
} from './entities/member.entity';
import { MembersService } from './members.service';

@ApiTags('Hosts and helpers')
@Controller()
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get('weddings/:id/members')
  @ApiDoc({ summary: 'Hosts and helpers', type: MemberEntity, isArray: true })
  list(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
  ) {
    return this.members.list(userId, weddingId);
  }

  @Post('weddings/:id/members')
  @ApiDoc({
    summary: 'Invite a co-host, planner or helper',
    description:
      'Returns the link and a message to send from your own WhatsApp. A contributor must join with the number given here.',
    status: 201,
    type: MemberInviteEntity,
  })
  invite(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
    @Body() dto: InviteMemberDto,
  ) {
    return this.members.invite(userId, weddingId, dto);
  }

  @Post('members/join')
  @Throttle({ default: { limit: 10, ttl: TimeHelpers.minuteToMs(1) } })
  @ApiDoc({
    summary: 'Join a wedding from an invite link, once signed in',
    type: JoinedEntity,
  })
  join(@CurrentUser('id') userId: string, @Body() dto: JoinDto) {
    return this.members.join(userId, dto.token);
  }

  @Patch('members/:id')
  @ApiDoc({
    summary: 'Change a host or helper’s role, name or rules',
    type: MemberEntity,
  })
  update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMemberDto,
  ) {
    return this.members.update(userId, id, dto);
  }

  @Delete('weddings/:id/members/me')
  @ApiDoc({
    summary: 'Stop helping with this wedding',
    description:
      'Anyone but the owner. Access ends at once; guests you added keep "added by". Works on past weddings too.',
    status: 204,
  })
  leave(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) weddingId: string,
  ) {
    return this.members.leave(userId, weddingId);
  }

  @Delete('members/:id')
  @ApiDoc({ summary: 'Remove a host or helper', status: 204 })
  remove(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.members.remove(userId, id);
  }

  @Post('members/:id/resend')
  @ApiDoc({
    summary: 'A fresh invite link for someone who hasn’t joined',
    type: MemberInviteEntity,
  })
  resend(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.members.resend(userId, id);
  }
}

/** The invite link's landing page, before the helper signs in. */
@ApiTags('Hosts and helpers')
@IsPublic()
@Controller('public/helpers')
export class HelperLandingController {
  constructor(private readonly members: MembersService) {}

  @Get(':token')
  @Throttle({ default: { limit: 30, ttl: TimeHelpers.minuteToMs(1) } })
  @ApiDoc({
    summary: 'What a helper’s invite link shows',
    type: HelperLandingEntity,
  })
  landing(@Param() { token }: InviteTokenParamsDto) {
    return this.members.landing(token);
  }
}
