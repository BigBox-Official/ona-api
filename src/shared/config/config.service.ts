import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import envConfig from '@config/env.config';

export type EnvConfig = ReturnType<typeof envConfig>;

@Injectable()
export class CustomConfigService {
  constructor(private readonly configService: ConfigService) {}

  get env(): EnvConfig {
    return this.configService.getOrThrow<EnvConfig>('env');
  }
}
