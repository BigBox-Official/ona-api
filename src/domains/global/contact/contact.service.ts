import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CustomConfigService } from '@shared/config/config.service';
import { DatabaseService } from '@shared/database/database.service';
import { AdminEmailsService } from '@shared/email/services/admin-emails.service';
import { LoggerService } from '@shared/logger/logger.service';
import { redisUnavailable } from '@shared/redis/redis-unavailable';
import { RedisService } from '@shared/redis/redis.service';
import { TimeHelpers } from '@utils/functions/time-utils';
import type { SendContactDto } from './dto/send-contact.dto';
import { RecaptchaService } from './recaptcha.service';

const PER_ADDRESS_PER_HOUR = 5;
const PER_EMAIL_PER_HOUR = 5;

/** Hashed, so Redis never holds an address or an email. */
const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');

/**
 * The website's contact form. The message is stored first (it is never lost),
 * then emailed to the team. Neither the message nor the sender's email is ever
 * logged.
 */
@Injectable()
export class ContactService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly adminEmails: AdminEmailsService,
    private readonly recaptcha: RecaptchaService,
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
  ) {}

  async send(dto: SendContactDto, ip: string | undefined): Promise<void> {
    // A person never sees this field. Pretend it worked and keep nothing.
    if (dto.website?.trim()) return;

    await this.reserve(ip, dto.email);
    const score = await this.recaptcha.verify(dto.recaptchaToken, 'contact');

    const row = await this.db.contactMessage.create({
      data: {
        topic: dto.topic,
        name: dto.name,
        email: dto.email,
        weddingLink: dto.weddingLink?.trim() || null,
        message: dto.message,
        recaptchaScore: score,
      },
    });

    try {
      await this.adminEmails.contactMessage({
        topic: dto.topic,
        name: dto.name,
        email: dto.email,
        weddingLink: row.weddingLink,
        body: dto.message,
      });
      await this.db.contactMessage.update({
        where: { id: row.id },
        data: { emailedAt: new Date() },
      });
    } catch (error) {
      // The row is the record; the team finds it in the admin portal.
      this.logger.warn(
        `Contact message ${row.id} saved but not emailed: ${(error as Error).message}`,
        ContactService.name,
      );
    }

    // Tells them it arrived. Never throws; a bounced address can't fail the form.
    await this.adminEmails.contactReceived({
      topic: dto.topic,
      name: dto.name,
      email: dto.email,
      weddingLink: row.weddingLink,
      body: dto.message,
    });
  }

  /**
   * 5 an hour per address, 5 per sender email and a platform-wide cap, all in
   * Redis keyed on hashes. If Redis can't answer, nothing is accepted.
   */
  private async reserve(ip: string | undefined, email: string): Promise<void> {
    const hourSeconds = TimeHelpers.hoursToSeconds(1);
    const hour = Math.floor(Date.now() / TimeHelpers.hoursToMs(1));
    const limits: Array<{ key: string; max: number; platform?: boolean }> = [
      ...(ip
        ? [
            {
              key: `contact:ip:${digest(`ona:contact-ip:${ip}`)}:${hour}`,
              max: PER_ADDRESS_PER_HOUR,
            },
          ]
        : []),
      {
        key: `contact:email:${digest(`ona:contact-email:${email.toLowerCase()}`)}:${hour}`,
        max: PER_EMAIL_PER_HOUR,
      },
      {
        key: `contact:global:${hour}`,
        max: this.config.env.contact.maxPerHour,
        platform: true,
      },
    ];

    const taken: string[] = [];
    try {
      for (const { key, max, platform } of limits) {
        const count = await this.redis.incr(key);
        taken.push(key);
        if (count === 1) await this.redis.expire(key, hourSeconds * 2);
        if (count > max) {
          if (platform) {
            this.logger.error(
              `Contact form cap reached (${max} an hour). Someone may be sending on purpose: check the logs, and raise CONTACT_MAX_PER_HOUR if the traffic is real.`,
              ContactService.name,
            );
          }
          // Over the limit doesn't count, so a retry later isn't punished twice.
          for (const used of taken) await this.redis.decr(used);
          throw tooMany(
            hourSeconds - (Math.floor(Date.now() / 1000) % hourSeconds),
          );
        }
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.warn(
        `Contact limits could not be checked: ${(error as Error).message}`,
        ContactService.name,
      );
      throw redisUnavailable();
    }
  }
}

function tooMany(retryAfter: number): HttpException {
  const minutes = Math.max(1, Math.ceil(retryAfter / 60));
  return new HttpException(
    {
      code: 'TOO_MANY_REQUESTS',
      message: `You've sent a few messages already. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
      retryAfter,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}
