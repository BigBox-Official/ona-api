import { Module } from '@nestjs/common';
import { ContactController } from './contact.controller';
import { ContactService } from './contact.service';
import { RecaptchaService } from './recaptcha.service';

/** The website's contact form. */
@Module({
  controllers: [ContactController],
  providers: [ContactService, RecaptchaService],
})
export class ContactModule {}
