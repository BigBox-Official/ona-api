import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminBaseController } from '../admin-base.controller';
import { AdminNudgesService } from './admin-nudges.service';
import { NudgeFunnelQueryDto } from './dto/nudge-funnel-query.dto';
import { NudgeCommentsQueryDto } from './dto/nudge-comments-query.dto';
import { NudgeCommentEntity } from './entities/nudge-comment.entity';
import { SetNudgeSwitchDto } from './dto/set-nudge-switch.dto';
import { NudgeSwitchEntity } from './entities/nudge-switch.entity';
import { NudgeFunnelEntity } from './entities/nudge-funnel.entity';

@Controller('nudges')
export class AdminNudgesController extends AdminBaseController {
  constructor(private readonly nudges: AdminNudgesService) {
    super();
  }

  @Get('switch')
  @ApiDoc({
    summary: 'Are the "bring them back" emails switched on?',
    description:
      '`on` is the admin switch (off until someone turns it on). `allowedByServer` is `NUDGES_ENABLED`: without it the job is not scheduled and the switch does nothing. `running` is both.',
    type: NudgeSwitchEntity,
  })
  getSwitch() {
    return this.nudges.getSwitch();
  }

  @Put('switch')
  @ApiDoc({
    summary: 'Switch the "bring them back" emails on or off',
    description:
      'Off stops every hourly run before it looks at anyone; emails already sent stay sent, and nothing is lost: when it is turned on again each person carries on from their next step (a step more than 14 days late is skipped, not sent). Takes effect on the next run, within the hour. Audit-logged (`nudges.on`, `nudges.off`).',
    type: NudgeSwitchEntity,
  })
  setSwitch(@CurrentUser() admin: AuthUser, @Body() dto: SetNudgeSwitchDto) {
    return this.nudges.setSwitch(admin, dto.on);
  }

  @Get('comments')
  @ApiDoc({
    summary: 'What people wrote after "Something was confusing"',
    description:
      "Newest first, only answers that came with a comment, by when they were sent (`lastDays` 1 to 365, default 90; optional `stage`). Numbered pages or a cursor, like other admin lists. No name, email or id of the person or the wedding: a reader who wants to reply replies to the email. The text is from the public: show it as plain text. Not audit-logged. Comments are deleted with the account at the account purge, and cleared at the wedding's retention purge.",
    type: NudgeCommentEntity,
    isArray: true,
    isPaginated: true,
  })
  comments(@Query() query: NudgeCommentsQueryDto) {
    return this.nudges.comments(query);
  }

  @Get('funnel')
  @ApiDoc({
    summary: 'Did the "bring them back" emails work, per stage',
    description:
      'Per stage A to D over the last `lastDays` (default 90): people emailed, emails sent, who came back within 7 days of one, who has moved on since, who stopped the reminders, and the same `movedOn` count for the 10% holdout (who got nothing), so the two rates compare. Answers to the last email by type. `enabled` says whether emails are going out (the admin switch and `NUDGES_ENABLED`). Counts only: no names or addresses. "Moved on" is read now, not at the time.',
    type: NudgeFunnelEntity,
  })
  funnel(@Query() { lastDays }: NudgeFunnelQueryDto) {
    return this.nudges.funnel(lastDays);
  }
}
