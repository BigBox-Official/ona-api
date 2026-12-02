import {
  HttpException,
  HttpStatus,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';
import { TimeHelpers } from '@utils/functions/time-utils';

const SITEVERIFY = 'https://www.google.com/recaptcha/api/siteverify';
export const RECAPTCHA_MESSAGE =
  "We couldn't check that you're a person. Try again, or email us at hello@onarsvp.com.";

interface SiteVerifyAnswer {
  success?: boolean;
  score?: number;
  action?: string;
  hostname?: string;
}

/**
 * Checks a reCAPTCHA v3 token with Google. Fails closed: a token that doesn't
 * pass is `422 RECAPTCHA_FAILED`, and Google being unreachable is `503`, never
 * a free pass. With no secret (local development) the check is skipped.
 */
@Injectable()
export class RecaptchaService {
  constructor(
    private readonly config: CustomConfigService,
    private readonly logger: LoggerService,
  ) {}

  /** The score, or null where the check was skipped. */
  async verify(token: string, action: string): Promise<number | null> {
    const { recaptchaSecret, recaptchaMinScore, recaptchaHostname } =
      this.config.env.contact;
    if (!recaptchaSecret) return null;

    let answer: SiteVerifyAnswer;
    try {
      const response = await fetch(SITEVERIFY, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ secret: recaptchaSecret, response: token }),
        signal: AbortSignal.timeout(TimeHelpers.secondsToMs(5)),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      answer = (await response.json()) as SiteVerifyAnswer;
    } catch (error) {
      this.logger.warn(
        `reCAPTCHA could not be checked: ${(error as Error).message}`,
        RecaptchaService.name,
      );
      throw new HttpException(
        { code: 'RECAPTCHA_UNAVAILABLE', message: RECAPTCHA_MESSAGE },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const score = typeof answer.score === 'number' ? answer.score : 0;

    this.logger.log(score);
    this.logger.log(answer);
    this.logger.log(action);
    this.logger.log(recaptchaHostname);
    if (
      answer.success !== true ||
      answer.action !== action ||
      answer.hostname !== recaptchaHostname ||
      score < recaptchaMinScore
    ) {
      throw new UnprocessableEntityException({
        code: 'RECAPTCHA_FAILED',
        message: RECAPTCHA_MESSAGE,
      });
    }
    return score;
  }
}
