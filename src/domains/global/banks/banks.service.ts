import { createHash } from 'node:crypto';
import {
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  accountNumberProblem,
  BANK_COUNTRY_INFO,
  type Bank,
  type BankCountry,
} from '@ona-domain/banks';
import { LoggerService } from '@shared/logger/logger.service';
import { redisUnavailable } from '@shared/redis/redis-unavailable';
import { RedisService } from '@shared/redis/redis.service';
import { TimeHelpers } from '@utils/functions/time-utils';
import { BankDirectory } from './providers/bank-directory';

/** Banks rarely change: fresh for a day, and a month-old copy covers a Paystack outage. */
const FRESH_TTL = TimeHelpers.daysToSeconds(1);
const STALE_TTL = TimeHelpers.daysToSeconds(30);
/**
 * Account name lookups per hour. The wizard runs before sign-up, so most
 * callers are anonymous and limited by address (a couple adds a few accounts;
 * a shared office or phone network is why it isn't lower). Signed-in people
 * are limited by account.
 */
const RESOLVES_PER_HOUR = { user: 20, anonymous: 10 };

/** Who is asking: an account when signed in, otherwise just an address. */
export interface Caller {
  userId?: string;
  ip: string;
}

export type ResolveOutcome =
  | { status: 'verified'; accountName: string }
  | { status: 'unverified'; accountName: null };

@Injectable()
export class BanksService {
  /** One provider fetch per country at a time, so a cold cache isn't stampeded. */
  private readonly inflight = new Map<BankCountry, Promise<Bank[]>>();

  constructor(
    private readonly directory: BankDirectory,
    private readonly redis: RedisService,
    private readonly logger: LoggerService,
  ) {}

  async list(country: BankCountry): Promise<Bank[]> {
    const freshKey = this.key(country);
    const cached = await this.readCache(freshKey);
    if (cached) return cached;

    let pending = this.inflight.get(country);
    if (!pending) {
      pending = this.refresh(country).finally(() =>
        this.inflight.delete(country),
      );
      this.inflight.set(country, pending);
    }
    return pending;
  }

  /**
   * Looks up an account holder's name. Never cached: the name is personal
   * data and an account can be closed or renamed. If the provider can't
   * answer, the host can still save the account, unverified.
   */
  async resolve(
    caller: Caller,
    country: BankCountry,
    bankCode: string,
    accountNumber: string,
  ): Promise<ResolveOutcome> {
    const info = BANK_COUNTRY_INFO[country];
    if (!info.canResolveAccount) {
      throw new UnprocessableEntityException({
        code: 'COUNTRY_NOT_SUPPORTED',
        message: `We can't check account names in ${info.name} yet. You can still add the account.`,
        field: 'country',
      });
    }
    const problem = accountNumberProblem(country, accountNumber);
    if (problem) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_ERROR',
        message: problem,
        field: 'accountNumber',
      });
    }
    await this.takeResolveAttempt(caller);

    try {
      const result = await this.directory.resolveAccount(
        country,
        bankCode,
        accountNumber,
      );
      if (result.found) {
        return { status: 'verified', accountName: result.accountName };
      }
    } catch (error) {
      // The message holds a status only, never the account number.
      this.logger.warn(
        `Account lookup unavailable: ${(error as Error).message}`,
        BanksService.name,
      );
      return { status: 'unverified', accountName: null };
    }

    throw new UnprocessableEntityException({
      code: 'ACCOUNT_NOT_FOUND',
      message: "We couldn't find that account. Check the number and the bank.",
      field: 'accountNumber',
    });
  }

  private async refresh(country: BankCountry): Promise<Bank[]> {
    try {
      const banks = await this.directory.listBanks(country);
      if (!banks.length) throw new Error('Provider returned no banks');
      await this.writeCache(country, banks);
      return banks;
    } catch (error) {
      this.logger.warn(
        `Bank list for ${BANK_COUNTRY_INFO[country].name} failed: ${(error as Error).message}`,
        BanksService.name,
      );
      const stale = await this.readCache(this.key(country, true));
      if (stale) return stale;
      throw new ServiceUnavailableException({
        code: 'BANKS_UNAVAILABLE',
        message: "We can't load the banks right now. Try again in a moment.",
      });
    }
  }

  private key(country: BankCountry, stale = false) {
    return `banks:${this.directory.name}:${country}${stale ? ':stale' : ''}`;
  }

  /** A cache that can't answer isn't a reason to refuse: fall through to the provider. */
  private async readCache(key: string): Promise<Bank[] | null> {
    try {
      const value = await this.redis.get(key);
      return value ? (JSON.parse(value) as Bank[]) : null;
    } catch {
      return null;
    }
  }

  private async writeCache(country: BankCountry, banks: Bank[]) {
    const json = JSON.stringify(banks);
    try {
      await this.redis
        .multi()
        .set(this.key(country), json, 'EX', FRESH_TTL)
        .set(this.key(country, true), json, 'EX', STALE_TTL)
        .exec();
    } catch {
      // Uncached banks are still banks.
    }
  }

  /** Shared across instances; fails closed, since this is an abuse limit. */
  private async takeResolveAttempt({ userId, ip }: Caller) {
    const hour = Math.floor(Date.now() / TimeHelpers.hoursToMs(1));
    // Addresses are hashed so Redis never holds a raw one.
    const who = userId
      ? `u:${userId}`
      : `ip:${createHash('sha256').update(ip).digest('hex').slice(0, 24)}`;
    const key = `banks:resolve:${who}:${hour}`;
    let count: number;
    try {
      const [[, value]] = (await this.redis
        .multi()
        .incr(key)
        .expire(key, TimeHelpers.hoursToSeconds(2))
        .exec()) as [[Error | null, number], unknown];
      count = value;
    } catch {
      throw redisUnavailable();
    }
    const limit = userId ? RESOLVES_PER_HOUR.user : RESOLVES_PER_HOUR.anonymous;
    if (count > limit) {
      throw new HttpException(
        {
          code: 'TOO_MANY_REQUESTS',
          message: "You've checked a lot of accounts. Try again in an hour.",
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
