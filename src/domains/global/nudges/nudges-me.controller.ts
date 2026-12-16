import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { ApiErrors } from '@common/decorators/api/api-errors.decorator';
import { TimeHelpers } from '@utils/functions/time-utils';
import { CameBackDto } from './dto/came-back.dto';
import { NudgesService } from './services/nudges.service';

@ApiTags('Nudges')
@Controller('me')
export class NudgesMeController {
  constructor(private readonly nudges: NudgesService) {}

  @Post('came-back')
  @HttpCode(204)
  @Throttle({ default: { limit: 30, ttl: TimeHelpers.minuteToMs(1) } })
  @ApiDoc({
    summary: 'Tell us this visit came from one of our reminder emails',
    description:
      'Send the `from` the page was opened with, once, when the person lands (signed in). It marks the matching email as one that brought them back. Always 204: a `from` that is not a reminder, or matches no email sent to this account, changes nothing and says nothing. The first visit counts; repeating is safe. Nothing else is recorded.',
    status: 204,
  })
  @ApiErrors({ 422: ['VALIDATION_FAILED'], 429: ['TOO_MANY_REQUESTS'] })
  async cameBack(
    @CurrentUser('id') userId: string,
    @Body() dto: CameBackDto,
  ): Promise<void> {
    await this.nudges.cameBack(userId, dto.from);
  }
}
