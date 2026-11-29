import { Body, Controller, Ip, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { TimeHelpers } from '@utils/functions/time-utils';
import { ContactService } from './contact.service';
import { SendContactDto } from './dto/send-contact.dto';

@ApiTags('Contact')
@IsPublic()
@Controller('public/contact')
export class ContactController {
  constructor(private readonly contact: ContactService) {}

  @Post()
  @Throttle({ default: { limit: 20, ttl: TimeHelpers.minuteToMs(1) } })
  @ApiDoc({
    summary: 'Send a message from the website contact form',
    description:
      "Open to anyone, checked with reCAPTCHA v3 (`422 RECAPTCHA_FAILED`; `503` if Google can't be reached; skipped where no secret is set). The message is stored for the admin portal and emailed to the team (privacy topic to the privacy address), with the sender as Reply-To. 5 an hour per address and per sender email, plus a platform cap: `429` with `retryAfter`. Always 204 on success, including when the hidden `website` field is filled (nothing is kept).",
    status: 204,
  })
  async send(@Body() dto: SendContactDto, @Ip() ip: string): Promise<void> {
    await this.contact.send(dto, ip);
  }
}
