import {
  ConsoleLogger,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { LogLevel } from '@nestjs/common';
import { loggerStorage } from '@common/interceptors/logger-auth-context/logger-auth-context';
import { CustomConfigService } from '@shared/config/config.service';
import { redact } from '@utils/functions/redact';
import { TimeHelpers } from '@utils/functions/time-utils';

type LogFileKind = 'error' | 'fatal' | undefined;

const LOG_FILE_NAME = /^(\d{4}-\d{2}-\d{2})(?:\.(?:error|fatal))?\.log$/;

/**
 * Deletes dated log files older than the retention window. Anything else in the
 * directory is left alone. Returns the names of the deleted files.
 */
export async function pruneLogs(
  dir: string,
  retentionDays: number,
  now = new Date(),
): Promise<string[]> {
  const cutoff = now.getTime() - TimeHelpers.daysToMs(retentionDays);
  const deleted: string[] = [];

  for (const name of await fs.readdir(dir)) {
    const date = LOG_FILE_NAME.exec(name)?.[1];
    if (date && Date.parse(date) < cutoff) {
      await fs.rm(path.join(dir, name));
      deleted.push(name);
    }
  }

  return deleted;
}

@Injectable()
export class LoggerService
  extends ConsoleLogger
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logs: ReturnType<typeof this.readLogConfig>;
  private cleanupTimer?: NodeJS.Timeout;

  constructor(private readonly config: CustomConfigService) {
    super();
    this.logs = this.readLogConfig();
    this.setLogLevels(
      config.env.production
        ? ['log', 'warn', 'error', 'fatal']
        : ['log', 'warn', 'error', 'fatal', 'debug', 'verbose'],
    );
  }

  private readLogConfig() {
    return this.config.env.logs;
  }

  async onModuleInit() {
    if (!this.logs.toFile) return;

    await fs.mkdir(this.logs.dir, { recursive: true });
    await this.cleanup();

    this.cleanupTimer = setInterval(
      () => void this.cleanup(),
      TimeHelpers.daysToMs(1),
    );
    this.cleanupTimer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.cleanupTimer);
  }

  /** Removes log files past `LOG_RETENTION_DAYS`. Never throws. */
  async cleanup(): Promise<void> {
    try {
      const deleted = await pruneLogs(this.logs.dir, this.logs.retentionDays);
      if (deleted.length) {
        this.log(`Deleted ${deleted.length} expired log file(s)`, 'Logger');
      }
    } catch (error) {
      console.error('Log cleanup failed', error);
    }
  }

  log(message: unknown, ...rest: unknown[]) {
    super.log(this.write('log', message, rest), ...rest);
  }

  warn(message: unknown, ...rest: unknown[]) {
    super.warn(this.write('warn', message, rest), ...rest);
  }

  error(message: unknown, ...rest: unknown[]) {
    super.error(this.write('error', message, rest, 'error'), ...rest);
  }

  fatal(message: unknown, ...rest: unknown[]) {
    super.fatal(this.write('fatal', message, rest, 'fatal'), ...rest);
  }

  debug(message: unknown, ...rest: unknown[]) {
    super.debug(this.write('debug', message, rest), ...rest);
  }

  /** Masks the message, writes it to the day's file, and returns it for the console. */
  private write(
    level: LogLevel,
    message: unknown,
    rest: unknown[],
    kind?: LogFileKind,
  ): unknown {
    const masked = typeof message === 'string' ? redact(message) : message;

    if (this.logs.toFile && this.isLevelEnabled(level)) {
      const context = rest.at(-1);
      const stack = rest.length >= 2 ? rest[0] : undefined;
      const text = typeof masked === 'string' ? masked : JSON.stringify(masked);
      const userId = loggerStorage.getStore()?.userId;

      const entry = [
        `[${level.toUpperCase()}]`,
        new Date().toISOString(),
        `[${typeof context === 'string' ? context : 'Application'}]`,
        `[User: ${userId ?? 'anonymous'}]`,
        text,
      ].join('\t');

      void this.append(
        typeof stack === 'string' ? `${entry}\n${redact(stack)}` : entry,
        kind,
      );
    }

    return masked;
  }

  private async append(entry: string, kind: LogFileKind): Promise<void> {
    const date = new Date().toISOString().slice(0, 10);
    const file = path.join(
      this.logs.dir,
      `${date}${kind ? `.${kind}` : ''}.log`,
    );

    try {
      await fs.appendFile(file, `${entry}\n`);
    } catch (error) {
      console.error('Could not write to the log file', error);
    }
  }
}
