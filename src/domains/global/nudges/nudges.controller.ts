import { Body, Controller, HttpCode, Post, Query } from '@nestjs/common';
import { ApiBody, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { ApiErrors } from '@common/decorators/api/api-errors.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { TimeHelpers } from '@utils/functions/time-utils';
import { NudgeAnswerDto, StopNudgesDto } from './dto/nudge-answer.dto';
import { NudgesService } from './services/nudges.service';

@ApiTags('Nudges')
@IsPublic()
@Controller('public/nudges')
export class NudgesController {
  constructor(private readonly nudges: NudgesService) {}

  @Post('answer')
  @HttpCode(204)
  @Throttle({ default: { limit: 30, ttl: TimeHelpers.minuteToMs(1) } })
  @ApiDoc({
    summary: 'Record the answer to a "what got in the way?" email',
    description:
      'Open: the link in the email carries a signed single-purpose token and works without signing in. `later` asks once more in 30 days; `other` and `confusing` end that stage; `changed` quietly ends every stage for that wedding. The first answer counts; sending `confusing` again with a `detail` adds it. `404 NOT_FOUND` for a token that is invalid, expired or matches no email.',
    status: 204,
  })
  @ApiErrors({
    404: ['NOT_FOUND'],
    422: ['VALIDATION_FAILED'],
    429: ['TOO_MANY_REQUESTS'],
  })
  async answer(@Body() dto: NudgeAnswerDto): Promise<void> {
    await this.nudges.answer(dto.token, dto.answer, dto.detail);
  }

  @Post('stop')
  @HttpCode(204)
  @Throttle({ default: { limit: 30, ttl: TimeHelpers.minuteToMs(1) } })
  @ApiBody({ type: StopNudgesDto, required: false })
  @ApiQuery({ name: 't', required: false })
  @ApiDoc({
    summary: 'Stop the emails that bring people back to an unfinished wedding',
    description:
      'Open, one click: the token comes from the email footer’s link (the web app posts it in the body) or from `?t=` (the mail app’s own Unsubscribe button posts there, with a `List-Unsubscribe=One-Click` form body, RFC 8058). Turns off "Tips and reminders" for the account; never touches account or guest emails. Safe to repeat. `404 NOT_FOUND` for a token that is invalid or expired.',
    status: 204,
  })
  @ApiErrors({ 404: ['NOT_FOUND'], 429: ['TOO_MANY_REQUESTS'] })
  async stop(
    @Query('t') query?: string,
    // Not a DTO: a mail app's form body has a field the validator would refuse.
    @Body() body?: Record<string, unknown>,
  ): Promise<void> {
    const token = typeof body?.token === 'string' ? body.token : query;
    await this.nudges.stop(token ?? '');
  }
}
