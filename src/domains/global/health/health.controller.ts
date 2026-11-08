import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorService,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { DatabaseService } from '@shared/database/database.service';
import { RedisService } from '@shared/redis/redis.service';

@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly prisma: PrismaHealthIndicator,
    private readonly database: DatabaseService,
    private readonly indicators: HealthIndicatorService,
    private readonly redis: RedisService,
  ) {}

  @IsPublic()
  @SkipThrottle()
  @Get()
  @HealthCheck()
  // Raw because monitors expect Terminus's own shape.
  @ApiDoc({
    summary: 'Check that the API, its database and Redis are up',
    raw: true,
  })
  check() {
    return this.health.check([
      () => this.prisma.pingCheck('database', this.database),
      () => this.redisCheck(),
    ]);
  }

  private async redisCheck() {
    const indicator = this.indicators.check('redis');
    try {
      await this.redis.ping();
      return indicator.up();
    } catch {
      return indicator.down();
    }
  }
}
