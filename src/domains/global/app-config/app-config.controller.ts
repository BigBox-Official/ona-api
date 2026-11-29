import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';
import { TimeHelpers } from '@utils/functions/time-utils';
import { AppConfigService } from './app-config.service';
import { AppConfigQueryDto } from './dto/app-config-query.dto';
import { AppConfigEntity } from './entities/app-config.entity';

@ApiTags('App config')
@Controller('public/app-config')
export class AppConfigController {
  constructor(private readonly appConfig: AppConfigService) {}

  // Open: the apps ask before anyone signs in, and during maintenance.
  @IsPublic()
  @Get()
  @Throttle({ default: { limit: 120, ttl: TimeHelpers.minuteToMs(1) } })
  @Header('Cache-Control', 'public, max-age=60')
  @ApiDoc({
    summary: 'Update prompts, maintenance and notices for an app',
    description:
      'Read on launch and now and then after. Cacheable for 60 seconds. Never refused for maintenance (it is how the apps learn the message). Clients keep dismissals themselves, by `id:version`. A notice is included when it is switched on, has started, has not ended, is for this platform, and for a version-specific one the given version is older.',
    type: AppConfigEntity,
  })
  get(@Query() { platform, version }: AppConfigQueryDto) {
    return this.appConfig.get(platform, version);
  }
}
