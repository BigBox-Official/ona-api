import { NestFactory } from '@nestjs/core';
import { NestNodeApplication, NodeAdapter } from '@nestjs/platform-node';
import { AppModule, ObserveInstrument } from './app.module';
import { API_DOCUMENTS, setupApp } from './app.setup';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(
    AppModule,
    // Read directly because the adapter exists before the config module loads.
    new NodeAdapter({ trustProxy: process.env.TRUST_PROXY || undefined }),
    { instrument: ObserveInstrument },
  );

  setupApp(app);

  const { port, production } = app.get(CustomConfigService).env;
  await app.listen(port);

  const logger = app.get(LoggerService);
  logger.log(`Application running on: http://localhost:${port}`, 'Bootstrap');
  if (!production) {
    for (const doc of API_DOCUMENTS) {
      logger.log(
        `${doc.title} docs: http://localhost:${port}/${doc.path}`,
        'Bootstrap',
      );
    }
  }
}
void bootstrap();
